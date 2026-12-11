import json,glob,os,random,math
B=os.path.dirname(os.path.abspath(__file__))
P={};D={}
for f in glob.glob(os.path.join(B,'personas','*.json')):
    for p in json.load(open(f,encoding='utf8')): P[p['pid']]=p
for f in glob.glob(os.path.join(B,'derived','*.json')):
    d=json.load(open(f,encoding='utf8')); D[d['pid']]=d
S=json.load(open(os.path.join(B,'scores.json'),encoding='utf8'))
ax=list(next(iter(S.values())).keys())
def corr(a,b):
    x=[S[a][k] for k in ax]; y=[S[b][k] for k in ax]
    mx=sum(x)/len(x); my=sum(y)/len(y)
    num=sum((i-mx)*(j-my) for i,j in zip(x,y)); den=math.sqrt(sum((i-mx)**2 for i in x)*sum((j-my)**2 for j in y))
    return num/den if den else 0
pids=sorted(P); rng=random.Random(4242)
key={}; packets={0:[],1:[],2:[]}
order=pids[:]; rng.shuffle(order)
for i,pid in enumerate(order):
    near=sorted((x for x in pids if x!=pid), key=lambda x:-corr(pid,x))[:4]
    opts=[pid]+near; rng.shuffle(opts); L='ABCDE'
    key[f'case{i+1:02d}']={'pid':pid,'answer':L[opts.index(pid)],'options':dict(zip(L,opts))}
    t=[f'## case{i+1:02d}','후보 코어(성향 점수에서 뽑은 것, 위에서부터 가능성 높은 순):']+[f'{k+1}. {c["core"]}' for k,c in enumerate(D[pid]['candidates'])]
    t+=['','보기(실제 코어):']+[f'{L[j]}. {P[o]["true_core"]}' for j,o in enumerate(opts)]
    packets[i%3].append('\n'.join(t))
for j in range(3): open(os.path.join(B,'judge_hard',f'packet{j+1}.md'),'w',encoding='utf8').write('\n\n'.join(packets[j])+'\n')
json.dump(key,open(os.path.join(B,'judge_hard_key.json'),'w',encoding='utf8'),ensure_ascii=False,indent=1)
print('ok')
