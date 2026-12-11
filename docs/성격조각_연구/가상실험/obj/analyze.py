import json,os,sys,statistics as st
S=os.path.dirname(os.path.abspath(__file__))
K=json.load(open(f"{S}/key.json"))["key"]
names=["신체","음식","기계·장비","공간","물건","생물","사람·관계","글·문서","숫자·기록","코드","수식","자연의 원리","그림·디자인","소리·음악","영상","공예","이야기·세계관","사회","투자·장사"]
rows=[];t1=t3=t1p=0;n=0;chance3=0;cnt={i:0 for i in range(1,20)};mean={i:[] for i in range(1,20)}
for pid in sorted(K):
  f=f"{S}/answers/{pid}.json"
  if not os.path.exists(f): print("missing",pid); continue
  a=json.load(open(f))["objects"]; sc={int(k[1:]):v for k,v in a.items()}
  assert len(sc)==19,pid
  for i,v in sc.items(): mean[i].append(v)
  ok=K[pid]
  best=max(sc[i] for i in ok)
  # rank with ties: 1 + number strictly greater; tie-share
  greater=sum(1 for v in sc.values() if v>best); ties=sum(1 for v in sc.values() if v==best)
  top=[i for i,v in sc.items() if v==max(sc.values())]
  hit1 = best==max(sc.values())
  hit3 = greater<3
  hit1p = sc[ok[0]]==max(sc.values())
  n+=1;t1+=hit1;t3+=hit3;t1p+=hit1p
  chance3+=min(1,3*len(ok)/19)
  for i in top: cnt[i]+=1
  srt=sorted(sc.items(),key=lambda x:-x[1])[:4]
  rows.append((pid,"/".join(names[i-1] for i in ok),greater+1,ties,", ".join(f"{names[i-1]}{v}" for i,v in srt),hit1,hit3))
for r in rows: print(f"{r[0]} 정답[{r[1]}] 순위{r[2]}(동점{r[3]}) 상위: {r[4]} {'O' if r[5] else ('△' if r[6] else 'X')}")
print(f"\nN={n} 1위 적중(허용 포함, 동점 포함) {t1}/{n}, 3위 안 {t3}/{n}, 주 정답 1위 {t1p}/{n}, 무작위 3위 기대 {chance3:.1f}")
print("최고점 대상 빈도:",{names[i-1]:c for i,c in cnt.items() if c})
print("대상별 평균:",{names[i-1]:round(st.mean(v),1) for i,v in mean.items() if v})
