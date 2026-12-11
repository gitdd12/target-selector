import json,glob,os
B=os.path.dirname(os.path.abspath(__file__))
key=json.load(open(os.path.join(B,'채점키.json')))
items={it['id']:it for it in json.load(open(os.path.join(B,'../../척도_문항_v1.json')))['items']}
names=json.load(open(os.path.join(B,'../../척도_문항_v1.json')))['axes']
scores={}
for f in sorted(glob.glob(os.path.join(B,'answers','*.json'))):
    a=json.load(open(f)); pid=a['pid']; ans={k:int(v) for k,v in a['answers'].items()}
    assert len(ans)==52 and all(1<=v<=7 for v in ans.values()),pid
    per={}
    for q,v in ans.items():
        k=key[q]; val=8-v if k['reverse'] else v
        per.setdefault(k['axis'],[]).append((k['id'],val,v,k['reverse']))
    sc={ax:round((sum(x[1] for x in L)/len(L)-4)*5/3,1) for ax,L in per.items()}
    scores[pid]=sc
    vals=list(ans.values()); n=len(vals)
    style=f"1·7점 {sum(v in(1,7) for v in vals)/n:.0%}, 3~5점 {sum(3<=v<=5 for v in vals)/n:.0%}, 4점 {sum(v==4 for v in vals)/n:.0%}, 평균 {sum(vals)/n:.2f}"
    L=[f'# 응답자 {pid} 의 1부 점수','',f'응답 버릇: {style}','','| 축 | 이름 | 점수(−5~+5) | 문항별 원점수(역문항은 뒤집은 값) |','|---|---|---|---|']
    for ax in names:
        det='; '.join(f'"{items[i]["versions"][0]}" {val}'+(' (역문항, 원래 답 '+str(raw)+')' if rv else '') for i,val,raw,rv in per[ax])
        L.append(f'| {ax} | {names[ax]} | {sc[ax]:+.1f} | {det} |')
    open(os.path.join(B,'inputs',pid+'.md'),'w').write('\n'.join(L)+'\n')
json.dump(scores,open(os.path.join(B,'scores.json'),'w'),ensure_ascii=False,indent=1)
print(len(scores))
