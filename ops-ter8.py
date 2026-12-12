import io

p = 'docs/fidelity/ledger.md'
s = io.open(p, encoding='utf-8').read()
lines = s.split('\n')

# remove the wrong claim appended earlier (terrain is a water mask / file problem)
bad_marker = ' **2026-12-12 terrain 원인 확정(PR #708 닫힘, 코드 아닌 파일 문제):**'
fixed = False
for i, ln in enumerate(lines):
    if not ln.startswith('| busan-new-port '):
        continue
    c = ln.strip().strip('|').split('|')
    idx = c[-1].find(bad_marker)
    if idx >= 0:
        c[-1] = c[-1][:idx].rstrip()
        fixed = True
    lines[i] = '|' + '|'.join(c) + '|'
    break

assert fixed, 'wrong claim not found'

note = (
    " **2026-12-12 terrain relief 이식 성공(PR #708, main 459b890):** UrbanMapLayer 가 terrain.webp 를 "
    "한 번도 안 그리던 것을 이식했다(350KB 를 매 방문 받고 버림). **내 오판 정정:** 처음에 RGB 로만 읽어 "
    "'78%가 검정이라 파일이 물 마스크'라 했으나, RGBA 로 읽으면 알파 0 이 1,863,733/2,466,436(76%), "
    "알파 >100 이 481,740(20%)로 투명 relief 가 정상이었다. **진짜 원인은 img.decoding='async'** 였다. "
    "브라우저가 픽셀 준비 전에 엘리먼트를 돌려주고 그 상태의 drawImage 는 아무것도 안 그린다. "
    "그래서 이미지 200/350KB·mock drawImage=1 같은 정적 검사가 다 통과하는데 프로덕션 프레임은 그대로였다. "
    "제거 + 캐시 완료 동기 확인으로 고쳤다. **실측:** 변화 픽셀 10,731 → 55,766, 변화가 언덕(y 700-800)·"
    "야드(y 300)·배후(y 200)에 퍼져 relief 가 지면에 내려앉음을 확인. 점수 5→6/10(결함 NONE, 판정 변동). "
    "**여섯 번째 시도이며 처음으로 지면 질감 축이 실제로 움직였다.** 7 미달 유지."
)
for i, ln in enumerate(lines):
    if not ln.startswith('| busan-new-port '):
        continue
    c = ln.strip().strip('|').split('|')
    c[-1] = c[-1].rstrip() + note
    lines[i] = '|' + '|'.join(c) + '|'
    break

io.open(p, 'w', encoding='utf-8').write('\n'.join(lines))
out = io.open(p, encoding='utf-8').read()
print('wrong removed:', '코드 아닌 파일 문제' not in out, '| new added:', 'terrain relief 이식 성공' in out)
