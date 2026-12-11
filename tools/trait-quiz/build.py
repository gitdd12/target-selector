# 검사 페이지 만들기: head.html + body.html + data.js + icons.js를 합쳐서 두 파일을 만든다.
#  - dist/성향조각검사.html: 아티팩트로 올리는 본문(문서 뼈대 없음)
#  - dist/성향조각검사_단독.html: 그대로 열 수 있는 단독 파일
import os
D=os.path.dirname(os.path.abspath(__file__))
r=lambda n:open(os.path.join(D,n),encoding='utf-8').read()
h=r('head.html');d=r('data.js')+'\n'+r('icons.js');b=r('body.html')
i=b.index('<script>')+len('<script>\n')
os.makedirs(os.path.join(D,'dist'),exist_ok=True)
open(os.path.join(D,'dist','성향조각검사.html'),'w',encoding='utf-8').write(h+b[:i]+d+'\n'+b[i:])
pre='<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
open(os.path.join(D,'dist','성향조각검사_단독.html'),'w',encoding='utf-8').write(pre+h+'\n</head>\n<body>\n'+b[:i]+d+'\n'+b[i:]+'\n</body>\n</html>\n')
print('built')
