import json,glob,os,sys
B=os.path.dirname(os.path.abspath(__file__))
key=json.load(open(os.path.join(B,'채점키.json'),encoding='utf8'))
out={}
for f in sorted(glob.glob(os.path.join(B,'answers','*.json'))):
    a=json.load(open(f,encoding='utf8'))
    pid=a['pid']; ans=a['answers']
    s={};n={}
    for q,v in ans.items():
        ax=key[q]['axis']; s[ax]=s.get(ax,0)+int(v); n[ax]=n.get(ax,0)+1
    out[pid]={ax:round((s[ax]/n[ax]-4)*5/3,1) for ax in s}
    if len(ans)!=51: print('WARN',pid,len(ans))
json.dump(out,open(os.path.join(B,'scores.json'),'w',encoding='utf8'),ensure_ascii=False,indent=1)
print(len(out))
