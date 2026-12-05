#!/usr/bin/env python3
"""Usage: score.py <original.dylib> ['out_*.o']
Compare functions in compiled .o files against the same functions in the target dylib.
Normalises away addresses, branch targets and RIP-relative displacements, then reports
exact-match counts and average similarity per compiler/opt-level."""
import subprocess, re, sys, glob, difflib, collections

TARGET = sys.argv[1]  # the original dylib, supplied by you; never commit it
OBJDUMP = 'llvm-objdump'

def disasm(path, start=None, stop=None):
    cmd = [OBJDUMP, '-d', '--no-show-raw-insn', '--no-leading-addr', '--x86-asm-syntax=intel']
    if start is not None:
        cmd += [f'--start-address={start:#x}', f'--stop-address={stop:#x}']
    return subprocess.run(cmd + [path], capture_output=True, text=True).stdout

def norm(line):
    line = line.split('#')[0].strip()
    line = re.sub(r'<[^>]*>', '', line)
    line = re.sub(r'\b(call|jmp|j[a-z]{1,3}|loop[a-z]{0,2})\s+0x[0-9a-f]+', r'\1 T', line)
    line = re.sub(r'\[rip [+-] 0x[0-9a-f]+\]', '[rip+R]', line)
    line = re.sub(r'\[rip\]', '[rip+R]', line)
    return re.sub(r'\s+', ' ', line).strip()

def split_funcs(text):
    funcs, cur, name = {}, [], None
    for l in text.splitlines():
        m = re.match(r'^(?:[0-9a-f]+ )?<(.+)>:$', l)
        if m:
            if name: funcs[name] = cur
            name, cur = m.group(1), []
        elif name and l.strip() and not l.startswith('Disassembly'):
            n = norm(l)
            if n and n not in ('nop', 'int3') and not n.startswith('nop '):
                cur.append(n)
    if name: funcs[name] = cur
    return funcs

# target symbol table: name -> (start, stop)
syms = []
for l in subprocess.run(['llvm-nm', '-n', '--defined-only', TARGET], capture_output=True, text=True).stdout.splitlines():
    p = l.split()
    if len(p) == 3 and p[1] in 'tT': syms.append((int(p[0], 16), p[2]))
rng = {n: (a, syms[i+1][0] if i+1 < len(syms) else a+0x1000) for i, (a, n) in enumerate(syms)}

def target_func(name):
    if name not in rng: return None
    a, b = rng[name]
    f = split_funcs(disasm(TARGET, a, b))
    return next(iter(f.values()), None)

objs = sorted(glob.glob(sys.argv[2] if len(sys.argv) > 2 else 'out_*.o'))
groups = collections.defaultdict(list)
for o in objs:
    key = re.sub(r'_(imgui|imgui_draw)\.o$', '', o.split('/')[-1])
    groups[key].append(o)

cache = {}
results = {}
for key, files in sorted(groups.items()):
    exact = total = 0; sims = []
    for o in files:
        for name, ins in split_funcs(disasm(o)).items():
            if name not in rng or len(ins) < 4: continue
            if name not in cache: cache[name] = target_func(name)
            t = cache[name]
            if not t: continue
            total += 1
            if t == ins: exact += 1
            sims.append(difflib.SequenceMatcher(None, t, ins, autojunk=False).ratio())
    results[key] = (exact, total, sum(sims)/max(1, len(sims)))
    print(f'{key:14} exact {exact:4}/{total:<4} avg similarity {results[key][2]*100:5.1f}%', flush=True)
