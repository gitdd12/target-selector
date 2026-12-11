import json,glob,os,random
B=os.path.dirname(os.path.abspath(__file__))
P={}
for f in glob.glob(os.path.join(B,'personas','*.json')):
    for p in json.load(open(f,encoding='utf8')): P[p['pid']]=p
D={}
for f in glob.glob(os.path.join(B,'derived','*.json')):
    d=json.load(open(f,encoding='utf8')); D[d['pid']]=d
pids=sorted(P); assert len(D)==len(P), (len(D),len(P))
rng=random.Random(777)
key={}; packets={0:[],1:[],2:[]}
order=pids[:]; rng.shuffle(order)
for i,pid in enumerate(order):
    others=[x for x in pids if x!=pid]; opts=[pid]+rng.sample(others,4); rng.shuffle(opts)
    letters='ABCDE'
    key[f'case{i+1:02d}']={'pid':pid,'answer':letters[opts.index(pid)],'options':dict(zip(letters,opts))}
    txt=[f'## case{i+1:02d}','후보 코어(성향 점수에서 뽑은 것, 위에서부터 가능성 높은 순):']
    txt+=[f'{k+1}. {c["core"]}' for k,c in enumerate(D[pid]['candidates'])]
    txt+=['','보기(실제 코어):']+[f'{letters[j]}. {P[o]["true_core"]}' for j,o in enumerate(opts)]
    packets[i%3].append('\n'.join(txt))
for j in range(3):
    open(os.path.join(B,'judge',f'packet{j+1}.md'),'w',encoding='utf8').write('\n\n'.join(packets[j])+'\n')
json.dump(key,open(os.path.join(B,'judge_key.json'),'w',encoding='utf8'),ensure_ascii=False,indent=1)
print('ok',len(key))
