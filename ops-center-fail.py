import io

p = 'docs/fidelity/ledger.md'
s = io.open(p, encoding='utf-8').read()
lines = s.split('\n')

note = (
    " **2026-12-12 중심 이동 시도 실패(PR #700 닫음, 시험이 잡음):** 6점을 막는 첫 격차가 프레임 빈 공간이라 보고 "
    "defaultCenter 를 남쪽 35.050으로 옮겼더니 터미널 회색 띠가 y 195-330 -> y 60-180으로 더 올라갔다(악화). "
    "북쪽 35.078로 뒤집자 tests/busan-new-port.test.ts:71 이 실패했다 - "Gadeokdo(남쪽 35.03)까지 프레임에 들어와야 한다"(sy<1000)를 "
    "지키는데 그 점이 sy 1083.98로 나갔다. 즉 35.064는 '터미널이 보임'과 '가덕도까지 프레임에 들어옴' 두 조건을 동시에 "
    "만족하는 값이고, 한쪽을 개선하면 다른 쪽이 깨진다. 중심 이동으로는 6점을 넘길 수 없다. "
    "**지면 디테일 재확인:** 도로는 이미 그려진다(184개, ground pass 5번). 확대 크롭에서 회색 도로가 지면을 지난다. "
    "건물은 498동 중 259동이 뷰포트 안(산업 66, 아파트 148)이라 '비어 있다'는 인상은 개수가 아니라 "
    "줌 0.139에서 작게 흩어진 크기 때문이다. 남은 격차는 지면 질감·건물 크기·밤 조명 범위 셋이며 모두 구조적이다."
)

hit = False
for i, ln in enumerate(lines):
    if not ln.startswith('| busan-new-port '):
        continue
    c = ln.strip().strip('|').split('|')
    c[-1] = c[-1].rstrip() + note
    lines[i] = '|' + '|'.join(c) + '|'
    hit = True
    break

assert hit, 'row not found'
io.open(p, 'w', encoding='utf-8').write('\n'.join(lines))
print('written:', '중심 이동 시도 실패' in io.open(p, encoding='utf-8').read())
