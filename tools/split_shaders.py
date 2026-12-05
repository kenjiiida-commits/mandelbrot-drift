#!/usr/bin/env python3
"""shaders/mandelbrot.frag（全部入りの元のプログラム）から、模様のグループごとの小さな
GPUプログラム shaders/md_*.frag を作る。スマホのGPUは大きすぎるプログラムを準備しきれない
ことがあるので、それぞれのグループで使う関数だけを残す。
使い方: python3 tools/split_shaders.py
"""
import re, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'shaders', 'mandelbrot.frag')

# グループ名 → そのグループで描く模様の番号（shaderMode）と、呼び出し方
CALL = {0: 'escapeTime(pos)', 1: 'escapeTime(pos)', 2: 'newton(pos)', 3: 'waves(pos)', 4: 'voronoi(pos)',
        5: 'kaleido(pos)', 6: 'water(pos)', 7: 'nebula(pos)', 8: 'snowflake(pos)', 9: 'soap(pos)',
        10: 'crystal(pos, uVar) * uJ.y', 11: 'imCave(pos)', 12: 'imLand(pos)', 13: 'imWarp(pos)',
        14: 'journey(pos)', 15: 'psy(pos)', 16: 'calm(pos) * uJ.y', 17: 'dizzy(pos) * uJ.y',
        18: 'gross(pos) * uJ.y', 19: 'satis(pos) * uJ.y', 20: 'lure(pos) * uJ.y', 21: 'combo(pos) * uJ.y',
        22: 'bubbleTunnel(pos) * uJ.y'}
GROUPS = [
    ('md_basic', [0, 1, 2, 3, 4, 6, 7, 8, 9]),
    ('md_kaleido', [5]),
    ('md_immersive', [10, 11, 12, 13, 14]),
    ('md_psy', [15]),
    ('md_calm', [16]),
    ('md_strange', [17, 18]),
    ('md_satis', [19, 20, 21]),
    ('md_bubble', [22]),
]

src = open(SRC, encoding='utf-8').read()
lines = src.split('\n')

# 上から順に「関数」と「それ以外（uniform・定数・コメントなど）」に分ける
items = []   # (kind, name, text)
i = 0
fn_head = re.compile(r'^(?:float|vec[234]|ivec[234]|int|bool|void|mat[234])\s+([A-Za-z_]\w*)\s*\(')
while i < len(lines):
    ln = lines[i]
    m = fn_head.match(ln)
    if m and not ln.rstrip().endswith(';'):
        name = m.group(1)
        buf = [ln]
        depth = ln.count('{') - ln.count('}')
        started = '{' in ln
        i += 1
        while i < len(lines) and (not started or depth > 0):
            buf.append(lines[i])
            depth += lines[i].count('{') - lines[i].count('}')
            if '{' in lines[i]:
                started = True
            i += 1
        items.append(('fn', name, '\n'.join(buf)))
        continue
    items.append(('other', None, ln))
    i += 1

fns = {}
for k, n, t in items:
    if k == 'fn':
        fns.setdefault(n, []).append(t)
ident = re.compile(r'\b([A-Za-z_]\w*)\s*\(')

def reachable(roots):
    seen, todo = set(), list(roots)
    while todo:
        n = todo.pop()
        if n in seen or n not in fns:
            continue
        seen.add(n)
        for body in fns[n]:
            for c in ident.findall(body):
                if c in fns and c not in seen:
                    todo.append(c)
    return seen

for gname, modes in GROUPS:
    body_main = None
    keep = set()
    # main を、このグループの模様だけを描くものに書きかえる
    dispatch = ['  int m = int(uMode + 0.5);', '  vec3 col = vec3(0.0);']
    for md in modes:
        dispatch.append(f'  if (m == {md}) col = {CALL[md]};' if md > 1 else f'  if (m == {md}) col = {CALL[md]};')
    out = []
    for k, n, t in items:
        if k == 'fn' and n == 'main':
            a = t.index('  int m = int(uMode + 0.5);')
            b = t.index('  fragColor = vec4(')
            main_t = t[:a] + '\n'.join(dispatch) + '\n' + t[b:]
            calls = set(ident.findall(main_t)) - {'main'}
            keep = reachable(calls)
            body_main = main_t
            break
    for k, n, t in items:
        if k == 'fn':
            if n == 'main':
                out.append(body_main)
            elif n in keep:
                out.append(t)
        else:
            out.append(t)
    text = '\n'.join(out)
    text = re.sub(r'\n{3,}', '\n\n', text)
    text = text.replace('#include <flutter/runtime_effect.glsl>\n',
                        '#include <flutter/runtime_effect.glsl>\n// このファイルは tools/split_shaders.py が mandelbrot.frag から作ったもの（手で直さない）\n', 1)
    path = os.path.join(ROOT, 'shaders', gname + '.frag')
    open(path, 'w', encoding='utf-8').write(text)
    print(f'{gname}.frag  模様{modes}  {text.count(chr(10))}行  関数{len(keep)}個')
