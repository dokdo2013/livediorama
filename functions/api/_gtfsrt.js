/**
 * Minimal zero-dependency GTFS-Realtime protobuf wire reader shared by Pages Functions
 * (MTA TripUpdates in rail.js, Transport for NSW ferry VehiclePositions in _ferries.js).
 *
 * Only the wire format is decoded here; field numbers follow the official
 * gtfs-realtime.proto (https://gtfs.org/realtime/reference/).
 * This module has no side effects and no Workers globals, so it is unit-testable.
 */

export function readVarint(buf, pos) {
  let val = 0;
  let shift = 0;
  while (pos < buf.length) {
    const b = buf[pos++];
    val += (b & 0x7f) * Math.pow(2, shift);
    if ((b & 0x80) === 0) return [val, pos];
    shift += 7;
    if (shift > 53) break;
  }
  return [val, pos];
}

/**
 * Walks protobuf fields in buf[start:end] and calls onField(field, wire, value, sliceStart, sliceEnd).
 * - wire 0 (varint): value = decoded number
 * - wire 1 (64-bit) / wire 5 (32-bit): sliceStart..sliceEnd = raw bytes
 * - wire 2 (length-delimited): value = length, sliceStart..sliceEnd = payload
 */
export function iterateFields(buf, start, end, onField) {
  let pos = start;
  while (pos < end) {
    const [tag, p1] = readVarint(buf, pos);
    pos = p1;
    const field = tag >>> 3;
    const wire = tag & 7;
    if (wire === 0) {
      const [v, p2] = readVarint(buf, pos);
      pos = p2;
      onField(field, wire, v, 0, 0);
    } else if (wire === 1) {
      if (pos + 8 > end) break;
      onField(field, wire, 0, pos, pos + 8);
      pos += 8;
    } else if (wire === 2) {
      const [len, p2] = readVarint(buf, pos);
      pos = p2;
      const sliceEnd = Math.min(end, pos + len);
      onField(field, wire, len, pos, sliceEnd);
      pos = sliceEnd;
    } else if (wire === 5) {
      if (pos + 4 > end) break;
      onField(field, wire, 0, pos, pos + 4);
      pos += 4;
    } else {
      break;
    }
  }
}

const textDec = new TextDecoder();

export function readStr(buf, s, e) {
  return textDec.decode(buf.subarray(s, e));
}

export function readFloat32(buf, s) {
  return new DataView(buf.buffer, buf.byteOffset + s, 4).getFloat32(0, true);
}

export function readFloat64(buf, s) {
  return new DataView(buf.buffer, buf.byteOffset + s, 8).getFloat64(0, true);
}

/**
 * Parses GTFS-RT FeedMessage → VehiclePosition entities.
 * FeedMessage.entity = 2; FeedEntity { id = 1, vehicle = 4 }
 * VehiclePosition { trip = 1, position = 2, current_status = 4, timestamp = 5, stop_id = 7, vehicle = 8 }
 * Position { latitude = 1 (float), longitude = 2 (float), bearing = 3 (float), odometer = 4 (double), speed = 5 (float, m/s) }
 * TripDescriptor { trip_id = 1, route_id = 5, direction_id = 6 }
 * VehicleDescriptor { id = 1, label = 2, license_plate = 3 }
 *
 * @param {Uint8Array} bytes
 * @returns {Array<{entityId:string, vehicleId:string, label:string, tripId:string, routeId:string,
 *   lat:number, lon:number, bearing:number|null, speedMps:number|null, timestamp:number|null,
 *   stopId:string, currentStatus:number|null}>}
 */
export function parseVehiclePositions(bytes) {
  const out = [];
  iterateFields(bytes, 0, bytes.length, (field, wire, _v, s, e) => {
    if (field !== 2 || wire !== 2) return; // FeedMessage.entity
    let entityId = "";
    let vp = null;
    iterateFields(bytes, s, e, (ef, ew, _ev, es, ee) => {
      if (ef === 1 && ew === 2) entityId = readStr(bytes, es, ee);
      if (ef !== 4 || ew !== 2) return; // FeedEntity.vehicle
      const rec = {
        entityId: "",
        vehicleId: "",
        label: "",
        tripId: "",
        routeId: "",
        lat: NaN,
        lon: NaN,
        bearing: null,
        speedMps: null,
        timestamp: null,
        stopId: "",
        currentStatus: null,
      };
      iterateFields(bytes, es, ee, (vf, vw, vv, vs, ve) => {
        if (vf === 1 && vw === 2) {
          iterateFields(bytes, vs, ve, (tf, tw, _tv, ts, te) => {
            if (tf === 1 && tw === 2) rec.tripId = readStr(bytes, ts, te);
            if (tf === 5 && tw === 2) rec.routeId = readStr(bytes, ts, te);
          });
        } else if (vf === 2 && vw === 2) {
          iterateFields(bytes, vs, ve, (pf, pw, _pv, ps) => {
            if (pw === 5) {
              const f = readFloat32(bytes, ps);
              if (pf === 1) rec.lat = f;
              else if (pf === 2) rec.lon = f;
              else if (pf === 3) rec.bearing = f;
              else if (pf === 5) rec.speedMps = f;
            }
          });
        } else if (vf === 4 && vw === 0) {
          rec.currentStatus = vv;
        } else if (vf === 5 && vw === 0) {
          rec.timestamp = vv;
        } else if (vf === 7 && vw === 2) {
          rec.stopId = readStr(bytes, vs, ve);
        } else if (vf === 8 && vw === 2) {
          iterateFields(bytes, vs, ve, (df, dw, _dv, ds, de) => {
            if (df === 1 && dw === 2) rec.vehicleId = readStr(bytes, ds, de);
            if (df === 2 && dw === 2) rec.label = readStr(bytes, ds, de);
          });
        }
      });
      vp = rec;
    });
    if (vp && Number.isFinite(vp.lat) && Number.isFinite(vp.lon) && !(vp.lat === 0 && vp.lon === 0)) {
      vp.entityId = entityId;
      out.push(vp);
    }
  });
  return out;
}
