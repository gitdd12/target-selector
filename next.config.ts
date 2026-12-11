import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 스펙 문서와 O*NET 데이터는 서버가 실행 중에 파일로 읽는다. 배포 때 함께 포함시킨다.
  // onnxruntime-node(검색 문장 임베딩)는 transformers.js가 createRequire로 불러와서 자동 추적에 잡히지 않는다.
  // 배포 서버(리눅스 x64)용 실행 파일만 넣는다.
  outputFileTracingIncludes: {
    "/api/**/*": [
      "./specs/**/*",
      "./data/**/*",
      // 검사 1부 → 코어 후보: 지시문과 축 정의를 실행 중에 문서에서 읽는다(src/lib/traits.ts)
      "./docs/성격조각_연구/코어후보_지시문_v0.md",
      "./docs/성격조각_연구/1층_성향_뼈대.md",
      "./node_modules/onnxruntime-node/package.json",
      "./node_modules/onnxruntime-node/dist/**/*",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/**/*",
      // onnxruntime-node가 require("onnxruntime-common")으로 부르는데, 이것도 자동 추적에 안 잡혀서 같이 넣는다
      // (안 넣으면 배포에선 "Cannot find module .../onnxruntime-common/..."으로 jobs 단계가 조용히 죽는다).
      "./node_modules/onnxruntime-common/**/*",
    ],
  },
  outputFileTracingExcludes: {
    "/api/**/*": ["./data/onet31/eval/**/*"],
  },
};

export default nextConfig;
