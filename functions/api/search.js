/**
 * Cloudflare Pages Function: /api/search
 * Yahoo!ローカルサーチAPI & ジオコーダAPIへの安全なプロキシ
 * 環境変数 YAHOO_APP_ID に Yahoo! JAPAN の Client ID を設定してください。
 */

const CHAIN_KEYWORDS = [
  "マクドナルド", "マック", "モスバーガー", "バーガーキング", "ロッテリア", "ファーストキッチン", "ウェンディーズ", "フレッシュネスバーガー", "ケンタッキー", "KFC", "サブウェイ",
  "スターバックス", "スタバ", "ドトール", "タリーズ", "サンマルクカフェ", "コメダ珈琲", "エクセルシオール", "ベローチェ", "カフェ・ド・クリエ", "プロント", "上島珈琲", "星乃珈琲", "ルノアール", "珈琲館", "ミスタードーナツ", "ミスド", "クリスピー・クリーム",
  "吉野家", "松屋", "すき家", "なか卯", "富士そば", "ゆで太郎", "小諸そば", "箱根そば", "いろり庵きらく", "丸亀製麺", "はなまるうどん", "日高屋", "幸楽苑", "リンガーハット", "てんや", "大戸屋", "やよい軒", "松のや",
  "ガスト", "デニーズ", "ジョナサン", "ロイヤルホスト", "サイゼリヤ", "ココス", "バーミヤン", "夢庵", "ジョイフル", "びっくりドンキー", "ヴィ・ド・フランス", "サンジェルマン", "リトルマーメイド", "アンデルセン"
];

function isChainStore(name = "") {
  return CHAIN_KEYWORDS.some((kw) => name.includes(kw));
}

function calcDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function classifyMorningCategory(name = "", genres = []) {
  const text = `${name} ${genres.join(" ")}`;
  if (/カフェ|喫茶|コーヒー|珈琲|紅茶|ティールーム/.test(text)) return "cafe";
  if (/パン|ベーカリー|サンドイッチ|ベーグル/.test(text)) return "bakery";
  if (/そば|蕎麦|うどん|ラーメン|拉麺|中華そば|麺/.test(text)) return "noodle";
  if (/和食|定食|食堂|海鮮|寿司|鮨|おにぎり|おむすび|牛丼|丼|日本料理|天ぷら|魚/.test(text)) return "washoku";
  if (/ファストフード|ハンバーガー|弁当|テイクアウト|軽食|ファミレス|ファミリーレストラン|ドーナツ/.test(text)) return "light";
  return "other";
}

function getCategoryLabel(cat, genres = []) {
  const map = {
    cafe: "喫茶・カフェ",
    washoku: "和食・定食",
    bakery: "パン・ベーカリー",
    noodle: "そば・うどん・麺",
    light: "軽食・ファミレス",
    other: genres[0] || "飲食店"
  };
  return map[cat] || "飲食店";
}

async function resolvePlaceToCoords(place, appId) {
  const geoUrl = new URL("https://map.yahooapis.jp/geocode/V1/geoCoder");
  geoUrl.searchParams.set("appid", appId);
  geoUrl.searchParams.set("query", place);
  geoUrl.searchParams.set("output", "json");
  geoUrl.searchParams.set("results", "5");

  const geoRes = await fetch(geoUrl.toString());
  if (geoRes.ok) {
    const geoData = await geoRes.json();
    const features = geoData.Feature || [];
    const preferred =
      features.find((f) => {
        const addr = f?.Property?.Address || "";
        return addr.startsWith("東京都") || addr.startsWith("神奈川県");
      }) || features[0];

    if (preferred?.Geometry?.Coordinates) {
      const [lonStr, latStr] = preferred.Geometry.Coordinates.split(",");
      return {
        lat: parseFloat(latStr),
        lon: parseFloat(lonStr),
        resolvedName: preferred.Name || place
      };
    }
  }

  const fallbackUrl = new URL("https://map.yahooapis.jp/search/local/V1/localSearch");
  fallbackUrl.searchParams.set("appid", appId);
  fallbackUrl.searchParams.set("query", place);
  fallbackUrl.searchParams.set("output", "json");
  fallbackUrl.searchParams.set("results", "5");

  const fbRes = await fetch(fallbackUrl.toString());
  if (fbRes.ok) {
    const fbData = await fbRes.json();
    const features = fbData.Feature || [];
    const preferred =
      features.find((f) => {
        const addr = f?.Property?.Address || "";
        return addr.startsWith("東京都") || addr.startsWith("神奈川県");
      }) || features[0];

    if (preferred?.Geometry?.Coordinates) {
      const [lonStr, latStr] = preferred.Geometry.Coordinates.split(",");
      return {
        lat: parseFloat(latStr),
        lon: parseFloat(lonStr),
        resolvedName: preferred.Name || place
      };
    }
  }

  return null;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const appId = env.YAHOO_APP_ID;

  if (!appId) {
    return new Response(
      JSON.stringify({
        error: "YAHOO_APP_ID が設定されていません。Cloudflare Pages の環境変数設定を確認してください。"
      }),
      { status: 500, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  }

  const url = new URL(request.url);
  let lat = parseFloat(url.searchParams.get("lat"));
  let lon = parseFloat(url.searchParams.get("lon"));
  const place = (url.searchParams.get("place") || "").trim();
  const openParam = (url.searchParams.get("open") || "now").trim();
  const category = (url.searchParams.get("category") || "all").trim();
  const dist = Math.min(Math.max(parseFloat(url.searchParams.get("dist") || "1.5"), 0.3), 10);
  const sort = url.searchParams.get("sort") === "hybrid" ? "hybrid" : "dist";

  let resolvedName = "";

  try {
    if (place) {
      const resolved = await resolvePlaceToCoords(place, appId);
      if (!resolved) {
        return new Response(
          JSON.stringify({
            error: `「${place}」の場所が見つかりませんでした。駅名や地名を変えてお試しください。`,
            shops: []
          }),
          { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } }
        );
      }
      lat = resolved.lat;
      lon = resolved.lon;
      resolvedName = resolved.resolvedName;
    }

    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      lat = 35.658034;
      lon = 139.701636;
      resolvedName = "渋谷駅周辺";
    }

    const yahooUrl = new URL("https://map.yahooapis.jp/search/local/V1/localSearch");
    yahooUrl.searchParams.set("appid", appId);
    yahooUrl.searchParams.set("output", "json");
    yahooUrl.searchParams.set("lat", String(lat));
    yahooUrl.searchParams.set("lon", String(lon));
    yahooUrl.searchParams.set("dist", String(dist));
    yahooUrl.searchParams.set("sort", sort);
    yahooUrl.searchParams.set("results", "100");

    if (category === "cafe") {
      yahooUrl.searchParams.set("gc", "0115");
    } else if (category === "washoku") {
      yahooUrl.searchParams.set("gc", "0101");
    } else if (category === "bakery") {
      yahooUrl.searchParams.set("gc", "01");
      yahooUrl.searchParams.set("query", "パン");
    } else {
      yahooUrl.searchParams.set("gc", "01");
    }

    if (openParam && openParam !== "any") {
      yahooUrl.searchParams.set("open", openParam);
    }

    const apiRes = await fetch(yahooUrl.toString());
    if (!apiRes.ok) {
      const errText = await apiRes.text();
      return new Response(
        JSON.stringify({
          error: `Yahoo! APIの呼び出しに失敗しました (HTTP ${apiRes.status})`,
          detail: errText.slice(0, 200)
        }),
        { status: 502, headers: { "Content-Type": "application/json; charset=utf-8" } }
      );
    }

    const data = await apiRes.json();
    const features = data.Feature || [];

    let shops = features
      .map((f) => {
        const coords = f?.Geometry?.Coordinates;
        if (!coords) return null;
        const [shopLonStr, shopLatStr] = coords.split(",");
        const shopLat = parseFloat(shopLatStr);
        const shopLon = parseFloat(shopLonStr);
        const prop = f.Property || {};
        const genres = (prop.Genre || []).map((g) => g.Name).filter(Boolean);
        const classified = classifyMorningCategory(f.Name, genres);

        return {
          id: f.Id || `${shopLat}-${shopLon}-${f.Name}`,
          name: f.Name || "名称不明",
          address: prop.Address || "住所情報なし",
          tel: prop.Tel1 || "",
          catchCopy: prop.CatchCopy || "",
          genres,
          category: classified,
          categoryLabel: getCategoryLabel(classified, genres),
          lat: shopLat,
          lon: shopLon,
          distance: calcDistanceMeters(lat, lon, shopLat, shopLon),
          isChain: isChainStore(f.Name || "")
        };
      })
      .filter(Boolean);

    if (category === "noodle") {
      shops = shops.filter((s) => s.category === "noodle");
    } else if (category === "light") {
      shops = shops.filter((s) => s.category === "light");
    }

    if (sort === "dist") {
      shops.sort((a, b) => a.distance - b.distance);
    }

    return new Response(
      JSON.stringify({
        center: { lat, lon, name: resolvedName },
        total: shops.length,
        shops
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=180"
        }
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: "検索処理中にエラーが発生しました。",
        detail: err?.message || String(err)
      }),
      { status: 500, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  }
}
