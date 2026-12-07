# Vessel liveries and hull classes

Operator paint for ships in the maritime scenes (`src/renderer/vessel-liveries.ts`). Each colour in
`OPERATOR_LIVERIES` is read from the Wikimedia Commons photographs listed below. Where the photographs
did not show a part (funnel mark, own box colour, boot top), the livery leaves it out and the ship keeps
its generic paint for that part. Hex values are visual estimates from 960 px thumbnails, read image by
image (2026-12-07); they are approximations, not brand specifications.

## How a ship gets its model and paint

- Hull class (`classifyHull`): AIS type 70-79 cargo, 80-89 tanker, 60-69 passenger, 31/32/50-59 tug and
  service craft, 30 fishing, 36/37 pleasure. Within cargo: names of container lines (prefixes below and a
  few more feeder lines) make a container ship (large from 230 m); `... SEAWAYS`, `STENA`, `FINN...`,
  `GRANDE ...` make a ro-ro; car-carrier names (`... HIGHWAY`, `... LEADER`, `HOEGH`, `GLOVIS`, ...) a PCTC;
  `BULK`/`ORE`/`COAL` a bulk carrier; a hull 12 m wide or less and 7.5x as long an inland barge. Passenger
  ships 200 m and longer, or cruise names from 120 m, are cruise ships. A mid-size cargo ship with no other
  clue stays a stable per-MMSI choice between bulk carrier and feeder, since AIS does not say which.
- Models (`tools/models/ships.py`, baked to `public/models/ship-*.ldm`): container large/feeder, bulk,
  general cargo, tanker, ro-ro (DFDS class, 195 x 26 m), PCTC (200 x 32 m), cruise (300 x 37 m), ferry,
  tug, inland motor cargo barge (110 x 11.4 m), fishing, small craft.
- Funnel marks are separate material slots on every funnel: `star` (seven points), `disc` (logo field),
  `band` (near the top). Without a livery they take the funnel colour and disappear.
- A liveried container ship paints four of its six box colours in the line's own boxes; the other two are
  other lines' boxes, as on real ships.

## Name patterns (first match wins)

- `MAERSK` / `MÆRSK` anywhere: maersk. `MSC ...`: msc (cargo hulls only; MSC passenger ships are cruise).
- `EVER ...`: evergreen. `COSCO ...`, `CSCL ...`: cosco. `CMA CGM ...`: cma-cgm. `ONE ...`: one.
- `HMM ...`, `HYUNDAI ...`: hmm. `HAPAG...` and, on container ships 230 m and over, `<CITY> EXPRESS`
  (Hapag-Lloyd's naming, e.g. Berlin Express): hapag-lloyd.
- `YM ...`, `YANG MING ...`: yang-ming. `ZIM ...`: zim. `SITC ...`: sitc. `KMTC ...`: kmtc. `OOCL ...`: oocl.
- `... SEAWAYS` (ro-ro and ferry hulls): dfds. `CARNIVAL ...`, `AIDA...` (cruise and ferry hulls).

## Where the photographs differ from common descriptions

- HMM: the photographs show a navy hull (#1F3F7F) and a beige funnel with the blue HMM wordmark and a red
  V line, not a grey hull with orange; the livery follows the photographs.
- Maersk: the boxes in these photographs are white / light grey with blue lettering; the traditional
  light-blue Maersk box was not seen, so it is not used.
- MSC: new ships (MSC Victorine, 2023) have a cream-yellow superstructure, older ones (MSC Amsterdam) white.
  The livery uses the newer one.
- Yang Ming: funnel and own boxes are not visible in the hull photographs; funnel stays generic. One
  candidate photo (YM Neptune at Haifa) was not a Yang Ming ship and was excluded.
- COSCO: the funnel close-up is COSCO Star (2014), before the 2016 COSCO SHIPPING merger, and may show the
  older funnel.
- DFDS: navy lower hull, white upper hull and superstructure (the ro-ro model's freight-deck sides use the
  superstructure colour). Boot top not visible.
- ONE: no separate funnel in the photographs (a magenta band over the bridge); funnel mark not seen.

## Sources and readings per operator

## MAERSK (Maersk Line)

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_Maersk
  - https://commons.wikimedia.org/wiki/Category:Maersk_Line_container_ships
  - https://commons.wikimedia.org/wiki/Category:Laura_M%C3%A6rsk_(ship,_2023)
  - https://commons.wikimedia.org/wiki/Category:Maersk_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:Laura_Maersk_IMO_9944546_C_Hamburg-02-04-2025_(1).jpg
  - [대표] https://commons.wikimedia.org/wiki/File:MAERSK_KWANGYANG_(IMO_9858747)_CONTAINER_SHIP.jpg
- 판독:
  - 건현: 하늘색 #4DB0DD (두 사진 모두 #4FA9DC~#4DB6DE).
  - 흘수선 아래: 적갈색 #B4483A (MAERSK_2에서 넓게 보임).
  - 상부구조: 베이지/크림 #DED3AC (#D8CBB0~#E6DCA8).
  - 굴뚝: 하늘색 #3FA6DA 패널 + 흰 7각 별 #FFFFFF (MAERSK_2에서 작게 확인). Laura Mærsk(메탄올 신조선)는 굴뚝 케이싱 #3C8FD0, 별은 해상도 부족으로 미확인.
  - 컨테이너: 흰/연회색 #E6E8EA 바탕에 파란 MAERSK 글자·별 (사진 속 박스 판독. 전통 Maersk 하늘색 박스는 이 사진들에서 확인 안 됨).
  - 선체 글자: 표준형은 남색 #1E3550 'MAERSK'(MAERSK_2). Laura Mærsk는 흰 글자 'LAURA MÆRSK', 'ALL THE WAY TO ZERO'(특수 도장).

## MSC (Mediterranean Shipping Company)

- 분류:
  - https://commons.wikimedia.org/wiki/Category:MSC_container_ships
  - https://commons.wikimedia.org/wiki/Category:MSC_Victorine_(ship,_2023)
  - https://commons.wikimedia.org/wiki/Category:MSC_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:MSC_VICTORINE_(54731058821).jpg
  - [대표] https://commons.wikimedia.org/wiki/File:MSC_Amsterdam_(IMO_9606338)_River_Weser_2016.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:MSC_22G1_MEDU_262157_1.jpg
- 판독:
  - 건현: 짙은 남색 #1B2236 (MSC_2는 거의 검정 #1C1F27로 보임).
  - 흘수선 아래: 적색 #A8432E.
  - 상부구조: 신조선(MSC Victorine)은 크림옐로 #E6CC6A, 구형(MSC Amsterdam)은 흰색 #F0F0EE. 두 사진이 다름.
  - 굴뚝: 크림옐로 #E6CC6A, 윗부분 검정. 마크는 검정 원판 #1A1A1A 안에 노란 소문자 'msc' (disc).
  - 컨테이너: 머스터드 노랑 #D2AE4C 바탕, 로고 글자 남흑색 #2B2F3A ('m/sc' 2단 워드마크, 측면 'MEDITERRANEAN SHIPPING CO'). 근거: MSC_x.jpg(박스 단독 사진). 선박 사진의 적재 박스에서는 MSC 박스 구분 못 함.
  - 선체 글자: 흰색 'MSC' #F2F2F2, 선수 선명 흰색.

## EVERGREEN (Evergreen Marine (선명 EVER*))

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Evergreen_Marine
  - https://commons.wikimedia.org/wiki/Category:Evergreen_container_ships
  - https://commons.wikimedia.org/wiki/Category:Ever_Given_(ship,_2018)
  - https://commons.wikimedia.org/wiki/Category:Evergreen_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:Ever_Given_IMO_9811000_C_Hamburg_06-02-2023_(1).jpg
  - [대표] https://commons.wikimedia.org/wiki/File:9811012_Ever_Golden_2018.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:Ever_Given_IMO_9811000_C_Hamburg_06-02-2023_(5).jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:Ever_Given_IMO_9811000_C_Hamburg_06-02-2023_(6).jpg
- 판독:
  - 건현: 짙은 녹색 #1F5045 (EVERGREEN_x에서는 #3E6B5A). 선미 쪽은 짙은 남흑색 #1C2430으로 나뉘어 보임.
  - 흘수선 아래: 주홍빛 빨강 #C8432F.
  - 상부구조: 흰색 #F0F0F0.
  - 굴뚝: 흰색 #E8E8E8, 꼭대기 검정 #1A1A1A, 아랫부분에도 검은 띠. 마크는 작은 초록 방사형 엠블럼 #2E8B57 (star로 적었으나 확신도 중간, 세부 모양 미확인).
  - 컨테이너: 녹색 #2E9A4C, 흰 글자 (흰 글자는 확신도 낮음).
  - 선체 글자: 흰색 'EVERGREEN' #F5F5F5, 선수 선명 흰색.

## COSCO (COSCO SHIPPING)

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_COSCO
  - https://commons.wikimedia.org/wiki/Category:COSCO_container_ships
  - https://commons.wikimedia.org/wiki/Category:COSCO_Shipping_Solar_(ship,_2019)
  - https://commons.wikimedia.org/wiki/Category:COSCO_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:COSCO_Shipping_Solar_IMO_9795646_C_Hamburg_24-08-2022_(1).jpg
  - [대표] https://commons.wikimedia.org/wiki/File:COSCO_ARIES_(50304896683).jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:Funnel_of_COSCO_Star_20140518.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:Cosco_22G1_CBHU_319897_2.jpg
- 판독:
  - 건현: 로열 블루 #2456A8 (#1F4A9A~#2A5BB0). COSCO Aries는 선수 불워크만 빨강 #C8323A.
  - 흘수선 아래: 적갈 빨강 #A03A2E.
  - 상부구조: 흰색 #F2F2F2, 브리지 최상단 빨간 띠 #D0302A (두 사진 모두). 래싱 브리지 빨강 #B8283A.
  - 굴뚝: COSCO Aries 원거리 사진에서 파랑 #2E5CA8 몸체 + 어두운 꼭대기 #2A2A2A. 근접 사진(Funnel of COSCO Star, 2014)은 파랑 #2478BE 몸체 + 아랫단 노란 띠 #F0C010 + 흰 엠블럼(마스트가 링을 관통, 아래 'COSCO' 글자). 단, COSCO Star 사진은 COSCO SHIPPING 통합(2016) 이전 도장일 수 있음.
  - 컨테이너: 미확인(현행). 박스 단독 사진(CBHU, 구 COSCO)은 연회색 #B4BAC0 바탕 + 파란 #1F4FC0 'COSCO' 글자. 선박 사진에서는 파란 박스(#2F5DA8)가 많이 보이나 자사 박스 확정 못 함.
  - 선체 글자: 흰색 'COSCO SHIPPING' #FFFFFF.

## CMA_CGM (CMA CGM)

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_CMA_CGM
  - https://commons.wikimedia.org/wiki/Category:CMA_CGM_container_ships
  - https://commons.wikimedia.org/wiki/Category:CMA_CGM_Marco_Polo_(ship,_2012)
  - https://commons.wikimedia.org/wiki/Category:CMA_CGM_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:Containerschiff_im_Elbe%C3%A4stuar_vor_Wittenbergen_(48985427713).jpg
  - [대표] https://commons.wikimedia.org/wiki/File:CMA_CGM_Marco_Polo_traveling_through_the_Savannah_Port,_Georgia,_USA.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:Funnel_mark_CMA_CGM.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:CMA_CGM_Jean_Mermoz_underway_on_Southampton_Water,_5_May_2026.jpg
- 판독:
  - 건현: 진한 로열/네이비 블루 #1E3A8A (CMA_CGM_x_2 Jean Mermoz #1C2A5A). 선수·선미 쪽 가는 빨간 가로줄/사선 #D0302A.
  - 흘수선 아래: 빨강 #C8322B.
  - 상부구조: 흰색 #F0F0F0.
  - 굴뚝: 흰색 #E6E8EA, 꼭대기 네이비 띠 #1F2A4A. 마크는 네이비 타원 링 #2B3466 안에 'CMA'(빨강 #B3202E)+'CGM'(네이비) 워드마크 (logo). 근거: Funnel mark CMA CGM.jpg (CMA CGM Eiffel).
  - 컨테이너: 진한 블루 #2B4C8C + 흰 'CMA CGM' 글자 (CMA_CGM_2 선수 쪽 박스).
  - 선체 글자: 흰색 'CMA CGM' #FFFFFF.

## ONE (Ocean Network Express)

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ocean_Network_Express_container_ships
  - https://commons.wikimedia.org/wiki/Category:ONE_Recognition_(ship,_2024)
  - https://commons.wikimedia.org/wiki/Category:Ocean_Network_Express_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:One_Recognition_IMO_9952701_C_Hamburg_18-04-2024_(1).jpg
  - [대표] https://commons.wikimedia.org/wiki/File:One_intelligence_march_2024.JPG
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:One_Recognition_IMO_9952701_C_Hamburg_18-04-2024_(4).jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:ONE_Recognition_IMO_9952701_C_Hamburg_16-01-2026_(2).jpg
- 판독:
  - 건현: 마젠타 #C81E7E (#D23C87로도 판독). 선수 불워크만 흰색 #F2F2F2.
  - 흘수선 아래: 어두운 적갈 #5A2A2E (띠가 좁아 확신도 중간).
  - 상부구조: 흰색 #F0F0F0, 윗단·중간에 마젠타 띠 #C8287A.
  - 굴뚝: 독립 굴뚝 없음. 상부구조 맨 윗단 마젠타 띠 #C8287A가 굴뚝 자리, 꼭대기 검정 배기관 #1A1A1A. 띠 위 흰 마크 가능성 있으나 모양 미확인.
  - 컨테이너: 마젠타 #C0307E + 흰 'ONE' 로고.
  - 선체 글자: 선체 중앙 흰 'ONE' #F0EEF0. 선수 흰 불워크에 마젠타 'ONE' + 'OCEAN NETWORK EXPRESS'.

## HMM (HMM (Hyundai Merchant Marine))

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_Hyundai_Merchant_Marine
  - https://commons.wikimedia.org/wiki/Category:HMM_Hanul_(ship,_2021)
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:HMM_Hanul_in_the_port_of_Hamburg.jpg
  - [대표] https://commons.wikimedia.org/wiki/File:HMM_Garam_container_ship_at_Port_de_Barcelona,_Barcelona,_Catalonia,_Spain,_2024_January.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:Container_ship_%22HMM_Le_Havre%22_in_the_Solent,_England.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:HMM_St_Petersburg_IMO_9868364_C_Hamburg_22-11-2023_(5).jpg
- 판독:
  - 건현: 짙은 네이비 블루 #1F3F7F (그늘에서 #1E2A4A, 원거리 사진 #2D4F72).
  - 흘수선 아래: 탁한 적갈 #8E4A45 (원거리 사진 #A8323A).
  - 상부구조: 크림/베이지 #D8CDB0.
  - 굴뚝: 황갈/베이지 #C8B38C, 꼭대기도 같은 색(별도 띠 없음). 마크는 파란 대문자 'HMM' #2B5BA6 + 그 위 빨간 V자(쉐브론) 라인 #C8323C (logo). 근거: HMM St Petersburg 근접 사진.
  - 컨테이너: 미확인 (HMM 로고 박스 판별 안 됨, Commons에 HMM 컨테이너 분류 없음).
  - 선체 글자: 흰색 'HMM' #E6E8EA. 래싱 브리지 녹색 #2E9E5B(선체 도장 아님).

## HAPAG_LLOYD (Hapag-Lloyd)

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_Hapag-Lloyd
  - https://commons.wikimedia.org/wiki/Category:Hapag-Lloyd_container_ships
  - https://commons.wikimedia.org/wiki/Category:Berlin_Express_(ship,_2023)
  - https://commons.wikimedia.org/wiki/Category:Hapag-Lloyd_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:Berlin_Express_IMO_9540118_C_Hamburg_30-09-2023_(1).jpg
  - [대표] https://commons.wikimedia.org/wiki/File:Berlin_Express_-_Hapag-Lloyd.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:Berlin_Express_IMO_9540118_C_Hamburg_26-01-2025_(7).jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:Berlin_Express_IMO_9540118_C_Hamburg_26-01-2025_(5).jpg
- 판독:
  - 건현: 짙은 네이비/차콜 #2B323C (#1E2533로도 판독).
  - 흘수선 아래: 적색 #A3232E.
  - 상부구조: 흰색 #F0F0EE.
  - 굴뚝: 주황 #F08A1E, 꼭대기 어두운 색 #2A2A2A. 마크는 파란 Hapag-Lloyd 돛(HL) 심볼 #1F3C88 (logo, 세부 형태 흐림).
  - 컨테이너: 주황 #E2732E + 흰 'Hapag-Lloyd' 로고.
  - 선체 글자: 흰/연회색 'Hapag-Lloyd' #E6E8EA + 주황 HL 물결 로고 #E2602A, 주황 'We care'. 선수 브레이크워터 주황 #E0702A.

## YANG_MING (Yang Ming)

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_Yang_Ming
  - https://commons.wikimedia.org/wiki/Category:Yang_Ming_container_ships
  - https://commons.wikimedia.org/wiki/Category:Yang_Ming_container_ships_in_Hamburg
  - https://commons.wikimedia.org/wiki/Category:Yang_Ming_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:YM_Fountain_IMO_9278090_C_Hamburg_24-06-2023.jpg
  - [제외: Yang Ming 선박 아님] https://commons.wikimedia.org/wiki/File:YM_Neptune_IMO_9464106_Haifa.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:Yang_Ming_container_ship_passing_Shivering_Sands_Fort,_aerial_2018_(2)_-_geograph.org.uk_-_5967537.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:Container_%E3%80%90_22G1_%E3%80%91_YMLU_254030(0)_%E3%80%90_Pictures_taken_in_Japan_%E3%80%91.jpg
- 판독:
  - 건현: 아주 짙은 네이비(거의 검정) #1E2633. (항공사진 YANG_MING_x는 적갈~검정 #3A2C30으로 보이나 사진 전체가 붉어 신뢰도 낮음.)
  - 흘수선 아래: 붉은 갈색 #7A3324.
  - 상부구조: 흰색 #F0F0EE, 선수루 불워크도 흰색.
  - 굴뚝: 미확인 (가려짐/너무 작음). 마크 미확인.
  - 컨테이너: 미확인(현행). 박스 단독 사진(YMLU)은 은회색 #9C9A92 바탕 + 빨간 테두리 흰 사각형 안 파란 'Y' #2E4C9C + 빨간 'YANG MING' #E0452E. 사진이 낡은 박스라 대표색으로 쓰기엔 근거 약함.
  - 선체 글자: 흰색 'YANG MING' #F2F2F2, 선수 한자(陽明 추정) + 선명.
  - 주의: 두 번째로 받은 YANG_MING_2.jpg(YM Neptune 분류)는 'YILMAR' 케미컬 탱커로 Yang Ming 선박이 아니어서 판독에서 제외.

## ZIM (ZIM Integrated Shipping Services)

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_Zim_Integrated_Shipping_Services
  - https://commons.wikimedia.org/wiki/Category:Zim_Integrated_Shipping_Services_container_ships
  - https://commons.wikimedia.org/wiki/Category:ZIM_Atlantic_(ship,_2009)
  - https://commons.wikimedia.org/wiki/Category:ZIM_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:ZIM_Atlantic_IMO_9440801_C_Hamburg_28-02-2023_(1).jpg
  - [대표] https://commons.wikimedia.org/wiki/File:ZIM_Rotterdam.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:ZIM_Atlantic_IMO_9440801_C_Hamburg_28-02-2023_(5).jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:ZIM_Atlantic_IMO_9440801_C_Hamburg_28-02-2023_(4).jpg
- 판독:
  - 건현: 로열 블루 #2B4FA6 (선미 짙은 남색 #1E3A8A). 선수루·불워크·갑판 가장자리 주황빛 빨강 #C8452E.
  - 흘수선 아래: 주황빛 빨강 #C55A3C.
  - 상부구조: 흰색 #F2F2F2.
  - 굴뚝: 독립 굴뚝 없이 흰 상부구조 위 짧은 연통, 케이싱 흰색 #F2F2F0, 끝 #2B2B2B. 상부구조 꼭대기 짙은 남색 가로띠 #1F2D5C (band, 마크인지 장식인지 불확실). 로고 미확인.
  - 컨테이너: 적갈/버건디 #8E3A34 + 흰 'ZIM' 로고 (ZIM 로고 확인은 ZIM.jpg).
  - 선체 글자: 흰색 선명 'ZIM ATLANTIC'. 선체 중앙 대형 운영사 글자는 이 사진들에서 확인 안 됨.
  - 참고: ZIM_2.jpg(ZIM Rotterdam)는 역광 실루엣이라 대부분 미확인.

## SITC (SITC Container Lines)

- 분류:
  - https://commons.wikimedia.org/wiki/Category:SITC_container_ships
  - https://commons.wikimedia.org/wiki/Category:SITC_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:SITC_Friendship,_an_8200-ton_container_ship_(http-www.sitcjapan.com-vessel.jsp)_(584846475).jpg
  - [대표] https://commons.wikimedia.org/wiki/File:Kota_Kinabalu_29_December_2023_20.jpg
- 판독:
  - 건현: 중간 톤 파랑 #3E82B8 (SITC_2, 'SITC HAKATA'). SITC.jpg(SITC Friendship)는 짙은 녹색 #2F4A3C로 구도장/용선 추정.
  - 흘수선 아래: 적갈/빨강 #8E2F2A.
  - 상부구조: 흰색 #E8E8E6.
  - 굴뚝: 파랑 #3A78B0, 꼭대기 어두운 캡, 가운데 흰 띠 같은 것 #F0F0F0 (로고 여부 미확인).
  - 컨테이너: 파랑 #3B7DB4(흰 'SITC'), 적갈 #7A2E2A(흰 'SITC'), 흰색 #E6E6E2(파랑/빨강 'SITC') 혼재.
  - 선체 글자: 흰색 'SITC' #F4F4F4 (구형은 'SITC LINE').
  - 참고: SITC_2.jpg 파일명은 'Kota Kinabalu 29 December 2023 20.jpg'(SITC Hakata 분류에 속함).

## KMTC (KMTC (Korea Marine Transport Co.))

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_Korea_Marine_Transport
  - https://commons.wikimedia.org/wiki/Category:Korea_Marine_Transport_container_ships
  - https://commons.wikimedia.org/wiki/Category:KMTC_Jakarta_(ship,_2001)
  - https://commons.wikimedia.org/wiki/Category:KMTC_Line_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:KMTC_Jakarta_at_Singapore_-_IMO_9217424_(3784429237).jpg
  - [대표] https://commons.wikimedia.org/wiki/File:SUNNY_PALM2.jpeg
- 판독:
  - 건현: 검정 #1A1A1D (두 사진 같음).
  - 흘수선 아래: 적색 #A8433A (KMTC_2 Sunny Palm에서만 보임).
  - 상부구조: 미확인 (두 사진 모두 프레임 밖, 보이는 흰 구조물은 다른 배).
  - 굴뚝: 미확인.
  - 컨테이너: 파랑 #2A5AA8 + 흰 'KMTC' 로고. 일부 적갈 #8E3A35 박스도 KMTC 표기로 보이나 불확실.
  - 선체 글자: 흰색 'KMTC LINE' #F2F2F2, 선수 한글·영문 선명.

## OOCL (OOCL (Orient Overseas Container Line))

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_Orient_Overseas_Container_Line
  - https://commons.wikimedia.org/wiki/Category:OOCL_Hong_Kong_(ship,_2017)
  - https://commons.wikimedia.org/wiki/Category:OOCL_containers
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:OOCL_Hong_Kong_in_Wilhelmshaven.jpg
  - [대표] https://commons.wikimedia.org/wiki/File:OOCL_HONG_KONG_1674.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:OOCL_Hong_Kong_in_Wilhelmshaven_p2.jpg
  - [보조(굴뚝·박스)] https://commons.wikimedia.org/wiki/File:Container_%E3%80%90_22G1_%E3%80%91_OOLU_367476(0)_%E3%80%90_Container_pictures_taken_in_Japan_%E3%80%91.jpg
- 판독:
  - 건현: 밝은 회백색 #D9DDE0 (그늘 #B8BEC4).
  - 흘수선 아래: 적색 #B83A32 (선미 사진 #8E2E28).
  - 상부구조: 흰색 #F0F0F0.
  - 굴뚝: 크림/연황 #D8C27E. 마크 미확인(너무 작음).
  - 컨테이너: 오프화이트/베이지 #E2E1D3 바탕 + 빨간 'OOCL' #D3202C (두 번째 O가 빨간 원판, 안에 흰 매화). 근거: OOLU 박스 단독 사진. 선박 사진의 적재 박스에선 OOCL 박스 미확인.
  - 선체 글자: 선체 중앙 빨간 'OOCL' #C8202E (O 안에 흰 매화). 선미·선수 선명은 파랑 #3A6EA5/#1F4E8C.

## DFDS (DFDS Seaways (로로선))

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_DFDS
  - https://commons.wikimedia.org/wiki/Category:Ships_of_DFDS_Seaways
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:Ficaria_Seaways.jpg
  - [대표] https://commons.wikimedia.org/wiki/File:Freesia_Seaways.JPG
- 판독:
  - 건현: 흘수선~주갑판 짙은 네이비 #1C2F5E (조명 따라 #1F3A8F), 그 위 창문 줄 있는 상부 선체 흰색 #F2F4F5 (hullUpper). 선수 쪽 네이비가 위로 비스듬히 올라감.
  - 흘수선 아래: 미확인 (적갈 실선이 아주 가늘게 보이나 단정 못 함).
  - 상부구조: 흰색 #F4F5F6.
  - 굴뚝: 짙은 네이비 #1C2F5E, 맨 위 배기관 검정/암갈. 마크는 흰 원판 #FFFFFF 안 네이비 몰타십자(DFDS 십자) → disc (십자 #1C2F5E).
  - 컨테이너: 해당없음 (로로선).
  - 선체 글자: 흰색 'DFDS' #FFFFFF. 선명 '... SEAWAYS'(흰 바탕엔 네이비, 네이비 바탕엔 흰 글자). 'DFDS SEAWAYS' 표기 여부는 가려져 미확인.

## CARNIVAL (Carnival Cruise Line)

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_Carnival_Cruise_Line
  - https://commons.wikimedia.org/wiki/Category:Carnival_Miracle_(ship,_2004)
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:Carnival_Miracle.jpg
  - [대표] https://commons.wikimedia.org/wiki/File:Funnel_du_carnival_Miracle.jpg
- 판독:
  - 건현: 대부분 흰색 #F4F5F7. 선수 아래 짙은 남색 #1E2F7A 사선 도장 + 경계 따라 선미까지 이어지는 빨간 띠 #C8102E.
  - 흘수선 아래: 미확인.
  - 상부구조: 흰색 #F4F5F7, 창 띠 어두운 색 #2A2E35 여러 층.
  - 굴뚝: 빨간 고래꼬리형 #C8102E (수평 날개). 측면 흰·남색 #1E3A8A 면 = Carnival 빨강·흰·파랑 로고 (logo, 세부 불분명).
  - 컨테이너: 해당없음.
  - 선체 글자: 선미 쪽 남색 'Carnival' 워드마크 #1E2F7A(원거리 추정), 선수 'CARNIVAL MIRACLE' 흰색 #E8ECF2.

## AIDA (AIDA Cruises)

- 분류:
  - https://commons.wikimedia.org/wiki/Category:Ships_of_AIDA_Cruises
  - https://commons.wikimedia.org/wiki/Category:AIDAdiva_(ship,_2007)
- 사진:
  - [대표] https://commons.wikimedia.org/wiki/File:AIDAdiva_(ship,_2007)_001.jpg
  - [대표] https://commons.wikimedia.org/wiki/File:AIDA_diva_im_Rostocker_Hafen_(2).jpg
- 판독:
  - 건현: 흰색 #F3F4F1. 선수에 빨강·주황 입술(#E0502A/#F08A1E, 검은 테두리), 노랑·검정 눈과 파란 테두리(#F2C230/#1A1A1A/#2F7FC8), 파란 물결무늬 #2F7FC8.
  - 흘수선 아래: 미확인.
  - 상부구조: 흰색 #F5F5F3, 창 줄 따라 진한 청색 띠 #1F4FA8.
  - 굴뚝: 흰색 #F5F5F3, 배기구 끝 검정 #1E1E1E. 마크는 여러 색 'AIDA' 로고(파랑 #2F6FC4, 노랑/주황 #F2B01E, 초록 #4DAA3C, 빨강 #E03A2E) → logo, 대표색 파랑.
  - 컨테이너: 해당없음.
  - 선체 글자: 파랑 #1F5FA8 'AIDAdiva', 'www.aida.de'.

## SYDNEY FERRIES (Freshwater and First Fleet classes)

- Matched by MMSI (`FLEET_LIVERIES`), not by name: MMSI from English Wikipedia, Freshwater-class ferry (infoboxes)
  and First Fleet-class ferry (vessel table). Details and the double-ended model: docs/fidelity/sydney-harbour.md.
- 사진: https://commons.wikimedia.org/wiki/File:Sydney_Ferries_DSC01594.JPG (Freshwater class and a smaller ferry in
  the same livery): hull `#1e6b35` green, superstructure and funnel `#ede3be` cream, funnel top dark, window band black.
