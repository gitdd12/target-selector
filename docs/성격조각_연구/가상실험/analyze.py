import json,glob,os,math,collections
B=os.path.dirname(os.path.abspath(__file__))
P={};D={}
for f in glob.glob(os.path.join(B,'personas','*.json')):
    for p in json.load(open(f,encoding='utf8')): P[p['pid']]=p
for f in glob.glob(os.path.join(B,'derived','*.json')):
    d=json.load(open(f,encoding='utf8')); D[d['pid']]=d
S=json.load(open(os.path.join(B,'scores.json'),encoding='utf8'))
K=json.load(open(os.path.join(B,'judge_key.json'),encoding='utf8'))
R={}
for f in glob.glob(os.path.join(B,'judge','result*.json')): R.update(json.load(open(f,encoding='utf8')))
rows=[];hit=0;rk=[];tr=collections.Counter()
for case,k in K.items():
    r=R[case]; ans=k['answer']; pid=k['pid']
    rat=r['ratings']; true=rat[ans]
    rank=1+sum(1 for L,v in rat.items() if v>true)
    ties=sum(1 for L,v in rat.items() if v==true and L!=ans)
    ok=r['pick']==ans; hit+=ok; rk.append(rank); tr[true]+=1
    rows.append((pid,ok,true,rank,ties,P[pid]['true_core'],P[pid]['driver_note'],D[pid]['candidates'][0]['core'],D[pid]['determinacy'],r['note']))
n=len(rows)
print(f'5지선다 적중 {hit}/{n} = {hit/n:.0%} (우연 20%)')
print('진짜 보기에 준 점수 분포', dict(sorted(tr.items())))
print('진짜 보기 순위 분포', dict(sorted(collections.Counter(rk).items())))
# by group
for g in ['G1','G2','G3']:
    gr=[x for x in rows if x[0].startswith(g)]; print(g, sum(x[1] for x in gr),'/',len(gr))
# profile similarity
ax=list(next(iter(S.values())).keys())
def corr(a,b):
    x=[S[a][k] for k in ax]; y=[S[b][k] for k in ax]
    mx=sum(x)/len(x); my=sum(y)/len(y)
    num=sum((i-mx)*(j-my) for i,j in zip(x,y)); den=math.sqrt(sum((i-mx)**2 for i in x)*sum((j-my)**2 for j in y))
    return num/den if den else 0
pairs=sorted(((corr(a,b),a,b) for i,a in enumerate(sorted(S)) for b in sorted(S)[i+1:]),reverse=True)[:6]
print('가장 비슷한 프로필 쌍', [(round(c,2),a,b) for c,a,b in pairs])
json.dump([dict(zip(['pid','hit','true_rating','rank','ties','true_core','driver','top_candidate','determinacy','judge_note'],r)) for r in sorted(rows)],open(os.path.join(B,'result_rows.json'),'w',encoding='utf8'),ensure_ascii=False,indent=1)
