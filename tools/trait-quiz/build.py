# 검사 페이지 만들기: head.html + body.html + data.js + icons.js를 합쳐서 세 파일을 만든다.
#  - dist/성향조각검사.html: 아티팩트로 올리는 본문(문서 뼈대 없음)
#  - dist/성향조각검사_단독.html: 그대로 열 수 있는 단독 파일
#  - public/quiz.html: 서비스 판. /quiz.html?sid=세션번호 로 열고, 다 마치면 /api/sessions/{sid}/quiz 로 보낸 뒤 /s/{sid} 로 돌아간다.
#    테스트용 이동 탭은 ?test 가 있을 때만 보인다.
import os
D=os.path.dirname(os.path.abspath(__file__))
ROOT=os.path.dirname(os.path.dirname(D))
r=lambda n:open(os.path.join(D,n),encoding='utf-8').read()
h=r('head.html');d=r('data.js')+'\n'+r('icons.js');b=r('body.html')
i=b.index('<script>')+len('<script>\n')
os.makedirs(os.path.join(D,'dist'),exist_ok=True)
open(os.path.join(D,'dist','성향조각검사.html'),'w',encoding='utf-8').write(h+b[:i]+d+'\n'+b[i:])
pre='<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
open(os.path.join(D,'dist','성향조각검사_단독.html'),'w',encoding='utf-8').write(pre+h+'\n</head>\n<body>\n'+b[:i]+d+'\n'+b[i:]+'\n</body>\n</html>\n')
service='''<meta name="robots" content="noindex">
<link rel="stylesheet" href="/fonts/pretendard/pretendardvariable-dynamic-subset.css">
<script>
// mode=click: 클릭형 인터뷰(/c)에서 왔다. 1부(성향 문항)는 건너뛰고 2부(끌리는 대상)만 한 뒤 /c/[sid]로 돌아간다(2026-12-16).
const SERVICE=(()=>{const p=new URLSearchParams(location.search);const sid=p.get("sid")||"";const mode=p.get("mode")||"";return{sid,mode,notice:p.has("notice"),test:p.has("test"),async submit(payload){
  if(!sid)throw new Error("세션 정보가 없어요. 처음 화면에서 다시 시작해 주세요.");
  const url=mode==="click"?"/api/sessions/"+encodeURIComponent(sid)+"/click":"/api/sessions/"+encodeURIComponent(sid)+"/quiz";
  const body=mode==="click"?{action:"quizTargets",objects:payload.objects,eliminated:payload.eliminated,kept:payload.kept}:payload;
  const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.message||"보내지 못했어요. 다시 시도해 주세요.");
},
// 선택 창의 버튼: "ok"면 이동하면 되고, "wait"면 코어 후보를 아직 만드는 중(잠시 뒤 다시)
async path(choice){
  const r=await fetch("/api/sessions/"+encodeURIComponent(sid)+"/path",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({choice})});
  const j=await r.json().catch(()=>({}));
  if(r.status===409&&j.error==="not_ready")return"wait";
  if(!r.ok)throw new Error(j.message||"잠시 문제가 생겼어요. 다시 눌러 주세요.");
  return"ok";
},
go(){location.href=(mode==="click"?"/c/":"/s/")+encodeURIComponent(sid)}
}})();
</script>
'''
open(os.path.join(ROOT,'public','quiz.html'),'w',encoding='utf-8').write(pre+h+'\n'+service+'</head>\n<body>\n'+b[:i]+d+'\n'+b[i:]+'\n</body>\n</html>\n')
print('built')
