import json,os,glob,re,collections
B=os.path.dirname(os.path.abspath(__file__))
P={}
for f in glob.glob(os.path.join(B,'..','personas','*.json')):
    for p in json.load(open(f,encoding='utf8')): P[p['pid']]=p
rows={}
for mode in ('judge','judge_hard'):
    key=json.load(open(os.path.join(B,mode+'_key.json')))
    res={}
    for f in glob.glob(os.path.join(B,mode,'result*.json')): res.update(json.load(open(f)))
    hit=0; sc=collections.Counter()
    for c,k in key.items():
        r=res[c]; ok=r['pick']==k['answer']; hit+=ok
        sc[r['score'] if ok else 'miss']+=1
        rows.setdefault(k['pid'],{})[mode]=(ok,r['score'],r.get('why',''))
    print(mode,f'{hit}/{len(key)} ({hit/len(key):.0%})',dict(sc))
# collapse: candidates by phrase families
D={json.load(open(f))['pid']:json.load(open(f)) for f in glob.glob(os.path.join(B,'derived','*.json'))}
fam={'파고든 뒤 고침':r'(파고|캐내|밝혀|납득).*(고친|고쳐|바로잡|바꾼|바꿔)','감정의 결/분위기':r'결','곤란한 사람 돕기':r'(곤란|불편).*(사람|상대)|사람.*(곤란|불편)','기준 세워 정돈':r'기준.*(정돈|정리|나누)'}
for name,pat in fam.items():
    first=[p for p,d in D.items() if re.search(pat,d['candidates'][0]['core'])]
    anyc=[p for p,d in D.items() if any(re.search(pat,c['core']) for c in d['candidates'])]
    print(f'{name}: 1순위 {len(first)}명, 후보 어디든 {len(anyc)}명')
print()
for pid in sorted(rows):
    e=rows[pid]; print(pid,'쉬움',('O' if e['judge'][0] else 'X'),e['judge'][1],'어려움',('O' if e['judge_hard'][0] else 'X'),e['judge_hard'][1],'|',P[pid]['true_core'])
