/**
 * TMAP 소요시간(ETA) CLI 테스트
 *
 * 장소 이름 → 좌표(Kakao 검색) → ETA(TMAP) 흐름을 한 번에 확인합니다.
 * "의도한 장소로 인식됐는지"까지 출력합니다.
 *
 * 시각은 '도착 희망 시각'으로 해석됩니다(자동차는 도착시각 역산, 대중교통은 TMAP
 * 제약으로 현재 기준 근사). --depart 플래그를 주면 '출발 시각' 기준으로 동작합니다.
 *
 * Usage:
 *   npm run transport-check -- "<출발장소>" "<도착장소>" ["YYYY-MM-DDTHH:mm"] [--depart]
 *
 * 예:
 *   npm run transport-check -- "강남역" "서울시청" "2026-06-27T19:00"
 *   npm run transport-check -- "홍대입구역" "잠실 롯데월드타워"
 *   npm run transport-check -- "강남역" "서울시청" "2026-06-27T19:00" --depart
 *
 * 필요 env (.env.local):
 *   KAKAO_REST_API_KEY=...   (장소 검색)
 *   TMAP_APP_KEY=...         (소요시간)
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getRoute, buildSentence } from "../src/lib/tmap/route-eta";
import type { TimeMode } from "../src/lib/tmap/route-eta";
import type { LatLng } from "../src/types/transport";

// --- .env.local 로드 (외부 의존성 없이 최소 파서) ---
function loadEnv(file: string) {
  let raw: string;
  try {
    raw = readFileSync(resolve(process.cwd(), file), "utf8");
  } catch {
    return;
  }
  for (const line of raw.split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}
loadEnv(".env.local");
loadEnv(".env");

interface Place {
  name: string;
  address: string;
  category: string;
  coord: LatLng;
}

// Kakao 키워드 검색으로 장소명 → 좌표. 상위 후보들도 함께 반환.
async function geocode(query: string): Promise<Place[]> {
  const apiKey = process.env.KAKAO_REST_API_KEY;
  if (!apiKey) {
    throw new Error("KAKAO_REST_API_KEY 가 .env.local 에 설정되지 않았습니다.");
  }
  const params = new URLSearchParams({ query, size: "5" });
  const res = await fetch(
    `https://dapi.kakao.com/v2/local/search/keyword.json?${params}`,
    { headers: { Authorization: `KakaoAK ${apiKey}` } }
  );
  if (!res.ok) {
    throw new Error(
      `Kakao 검색 실패 (${res.status}): ${(await res.text()).slice(0, 200)}`
    );
  }
  const data = await res.json();
  return (data.documents ?? []).map(
    (d: {
      place_name: string;
      address_name: string;
      road_address_name?: string;
      category_name?: string;
      x: string;
      y: string;
    }): Place => ({
      name: d.place_name,
      address: d.road_address_name || d.address_name,
      category: d.category_name ?? "",
      // Kakao: x=경도(lng), y=위도(lat) → TMAP LatLng
      coord: { lon: parseFloat(d.x), lat: parseFloat(d.y) },
    })
  );
}

function fmtCoord(c: LatLng): string {
  return `(lon ${c.lon.toFixed(6)}, lat ${c.lat.toFixed(6)})`;
}

function won(n: number | null): string {
  return n == null ? "-" : `${n.toLocaleString("ko-KR")}원`;
}

function printCandidates(label: string, places: Place[]) {
  console.log(`\n[${label}] 검색 결과 ${places.length}건 — 1번을 사용합니다`);
  places.forEach((p, i) => {
    const mark = i === 0 ? "👉" : "  ";
    console.log(
      `${mark} ${i + 1}. ${p.name}  |  ${p.address}  ${
        p.category ? `| ${p.category} ` : ""
      }${fmtCoord(p.coord)}`
    );
  });
}

async function main() {
  const args = process.argv.slice(2);
  const departMode = args.includes("--depart");
  const positional = args.filter((a) => !a.startsWith("--"));
  const [originQ, destQ, timeArg] = positional;

  if (!originQ || !destQ) {
    console.error(
      'Usage: npm run transport-check -- "<출발장소>" "<도착장소>" ["YYYY-MM-DDTHH:mm"] [--depart]'
    );
    process.exit(1);
  }

  if (!process.env.TMAP_APP_KEY) {
    console.error("TMAP_APP_KEY 가 .env.local 에 설정되지 않았습니다.");
    process.exit(1);
  }

  const timeMode: TimeMode = departMode ? "departure" : "arrival";
  const when = timeArg ? new Date(timeArg) : new Date();
  if (timeArg && Number.isNaN(when.getTime())) {
    console.error(`시간 형식을 해석할 수 없습니다: "${timeArg}" (예: 2026-06-27T19:00)`);
    process.exit(1);
  }
  const timeRoleLabel = timeMode === "arrival" ? "도착 희망 시각" : "출발 시각";

  console.log("==== TMAP 소요시간 테스트 ====");
  console.log(`입력 출발장소 : "${originQ}"`);
  console.log(`입력 도착장소 : "${destQ}"`);
  console.log(
    `${timeRoleLabel}  : ${when.toLocaleString("ko-KR")} (${timeMode} 기준)`
  );
  if (timeMode === "arrival") {
    console.log("주의: 대중교통은 TMAP 제약으로 '현재 기준' 근사치입니다(시각 미반영).");
  }

  const [originList, destList] = await Promise.all([
    geocode(originQ),
    geocode(destQ),
  ]);

  if (originList.length === 0) throw new Error(`출발장소를 못 찾음: "${originQ}"`);
  if (destList.length === 0) throw new Error(`도착장소를 못 찾음: "${destQ}"`);

  printCandidates("출발", originList);
  printCandidates("도착", destList);

  const origin = originList[0];
  const dest = destList[0];

  console.log("\n---- 인식된 장소 (이게 의도한 곳이 맞는지 확인) ----");
  console.log(`출발: ${origin.name} / ${origin.address} ${fmtCoord(origin.coord)}`);
  console.log(`도착: ${dest.name} / ${dest.address} ${fmtCoord(dest.coord)}`);

  console.log("\n---- TMAP ETA + 경로 호출 중... ----");
  const { eta, geometry } = await getRoute(origin.coord, dest.coord, when, timeMode, {
    includePath: true,
  });

  console.log("\n==== 결과 (소요시간) ====");
  console.log(`대중교통 : ${eta.transitMin ?? "-"}분 / 요금 ${won(eta.transitFare)}`);
  console.log(`자동차   : ${eta.carMin ?? "-"}분 / 통행료 ${won(eta.carFare)}`);
  console.log(`예상 택시: ${won(eta.taxiFare)}`);

  console.log("\n==== 결과 (지도 표시용 경로) ====");
  console.log(`자동차 경로 좌표점: ${geometry?.carPath.length ?? 0}개`);
  if (geometry?.transitPath.length) {
    console.log("대중교통 구간:");
    geometry.transitPath.forEach((seg, i) => {
      console.log(`  ${i + 1}. ${seg.mode} — ${seg.points.length}개 좌표점`);
    });
  } else {
    console.log("대중교통 구간: 없음");
  }

  console.log(
    `\n챗봇 멘트: ${buildSentence(eta, when.toLocaleString("ko-KR"), timeMode)}`
  );
}

main().catch((err) => {
  console.error("\n[transport-check] 오류:", err.message ?? err);
  process.exit(1);
});
