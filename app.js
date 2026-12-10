(function () {
  const C = window.APP_CONFIG, Q = window.QUESTIONS, M = window.SCORE_MODEL;
  const $ = (id) => document.getElementById(id);
  const state = { idx: 0, answers: [] };

  // FR-05: UTM + referrer 取得
  const params = new URLSearchParams(location.search);
  const utm = {};
  ["utm_source","utm_medium","utm_campaign","utm_content","utm_term"].forEach(k => utm[k] = params.get(k) || "");
  const referrer = document.referrer || "";

  $("title").textContent = C.title;
  $("lead").textContent = C.lead;
  $("target").textContent = C.target;
  $("privacy-note").textContent = C.privacyNote;
  $("mail-purpose").textContent = "利用目的：詳細レポートの送付" + (C.privacyNote ? "。" + C.privacyNote : "") + " メーリングリストへの登録は、上のチェックに同意いただいた場合のみ行います。";

  function show(id) { ["scr-start","scr-quiz","scr-result"].forEach(s => $(s).hidden = s !== id); }

  // NOTE: フロントでは正解を知らないため、簡易結果は「回答傾向ベースの暫定表示」ではなく
  // バックエンドなしでも成立するよう、自己申告スコアではなく回答パターンからは算出しない。
  // 仕様 4.1 の偏差値は本来「得点」が前提のため、実運用では設問を「正誤のない傾向診断」にするか、
  // 簡易結果もバックエンドの軽量スコアAPIで算出する設計に切り替える（README参照）。
  // このテンプレートでは、簡易結果はバックエンドの scoreOnly レスポンスがあればそれを使い、
  // 無い場合は「回答完了」表示に留め、偏差値の捏造をしない。
  function rankOf(dev) { for (const r of window.RANKS) if (dev >= r.min) return r.label; return "C"; }
  function deviationFromRate(rate) {
    const d = 50 + ((rate - M.meanRate) / M.sdRate) * 10;
    return Math.round(Math.min(M.max, Math.max(M.min, d)) * 10) / 10;
  }

  function renderQuestion() {
    const q = Q[state.idx];
    $("progress-text").textContent = `${state.idx + 1} / ${Q.length} 問`;
    $("progress-pct").textContent = Math.round((state.idx + 1) / Q.length * 100) + "%";
    $("q-remain").textContent = state.idx === Q.length - 1 ? "最後の設問です" : `あと ${Q.length - state.idx - 1} 問`;
    $("bar-fill").style.width = ((state.idx + 1) / Q.length * 100) + "%";
    $("q-axis").textContent = q.axis;
    $("q-text").textContent = q.text;
    $("btn-back").style.visibility = state.idx === 0 ? "hidden" : "visible";
    const box = $("q-options"); box.innerHTML = "";
    q.options.forEach((opt, i) => {
      const b = document.createElement("button");
      b.className = "option" + (state.answers[state.idx] === i ? " selected" : "");
      b.textContent = opt;
      b.onclick = () => { state.answers[state.idx] = i; renderQuestion(); setTimeout(next, 180); };
      box.appendChild(b);
    });
  }
  function next() {
    if (state.idx < Q.length - 1) { state.idx++; renderQuestion(); }
    else showResult();
  }
  $("btn-back").onclick = () => { if (state.idx > 0) { state.idx--; renderQuestion(); } };
  $("btn-start").onclick = () => { show("scr-quiz"); renderQuestion(); };

  async function showResult() {
    show("scr-result");
    // バックエンド設定時はスコアのみ先に取得（解説は返さない設計をバックエンド側で担保）
    if (C.backendEndpoint) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch(C.backendEndpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ mode: "scoreOnly", diagnosisId: C.diagnosisId, answers: state.answers }) });
          const data = await res.json();
          if (data && typeof data.deviation === "number") { fillResult(data); return; }
        } catch (e) { /* 1回だけリトライしてからフォールバックへ */ }
        if (attempt === 0) await new Promise(r => setTimeout(r, 1500));
      }
    }
    $("r-deviation").textContent = "—";
    $("r-rank").textContent = "—";
    $("r-summary").textContent = "回答を受け付けました。偏差値・ランクを含む詳細は、下のフォームからメールでお受け取りください（バックエンド未接続時はこの表示になります）。";
  }
  let lastResult = null;
  function fillResult(d) {
    lastResult = d;
    $("r-deviation").textContent = d.deviation;
    const rankEl = $("r-rank");
    rankEl.textContent = d.rank;
    rankEl.className = "rank-badge r" + d.rank;
    $("r-summary").textContent = d.summary || "";
    const ax = $("r-axes"); ax.innerHTML = "";
    (d.axes || []).forEach(a => {
      const row = document.createElement("div"); row.className = "axis-row";
      const pct = Math.max(4, Math.min(100, (a.deviation - 20) / 60 * 100));
      row.innerHTML = "";
      const head = document.createElement("div"); head.className = "axis-head";
      const n = document.createElement("span"); n.textContent = a.axis;
      const v = document.createElement("span"); v.textContent = "偏差値 " + a.deviation;
      head.appendChild(n); head.appendChild(v);
      const track = document.createElement("div"); track.className = "axis-track";
      const fill = document.createElement("div"); fill.className = "axis-fill"; fill.style.width = "0%";
      track.appendChild(fill); row.appendChild(head); row.appendChild(track); ax.appendChild(row);
      requestAnimationFrame(() => setTimeout(() => { fill.style.width = pct + "%"; }, 60));
    });
  }
  $("btn-share-x").onclick = () => {
    const d = lastResult || { deviation: "—", rank: "—" };
    const text = `${C.title}の結果は、偏差値${d.deviation}・ランク${d.rank}でした。あなたも測ってみて。`;
    const url = "https://twitter.com/intent/tweet?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(location.origin + location.pathname);
    window.open(url, "_blank", "noopener");
  };
  $("btn-restart").onclick = () => location.reload();

  // FR-04: メールフォーム（バリデーション＋二重送信防止）
  let sending = false, lastSentAt = 0;
  $("mail-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (sending) return;
    const email = $("mail-input").value.trim();
    const err = $("mail-error"); err.textContent = "";
    if (!email) { err.textContent = "メールアドレスを入力してください。"; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = "メールアドレスの形式が正しくありません。"; return; }
    if (Date.now() - lastSentAt < 30000) { err.textContent = "連続送信は30秒間隔を空けてください。"; return; }
    sending = true; const btn = $("btn-send"); btn.disabled = true; btn.textContent = "送信中…";
    try {
      if (!C.backendEndpoint) throw new Error("demo");
      const res = await fetch(C.backendEndpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ mode: "report", diagnosisId: C.diagnosisId, email, answers: state.answers,
          subscribe: $("mail-optin").checked, clientTimestamp: new Date().toISOString(), utm, referrer }) });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "送信に失敗しました。");
      if (typeof data.deviation === "number") fillResult(data);
      lastSentAt = Date.now();
      $("mail-done").hidden = false; $("mail-form").hidden = true;
    } catch (e) {
      console.error("report send failed:", e);
      err.textContent = e.message === "demo"
        ? "現在デモモードです（バックエンド未接続）。GASのURLを設定すると実際に送信されます。"
        : "送信に失敗しました。時間をおいて再試行してください。（詳細：" + e.message + "）";
    } finally { sending = false; btn.disabled = false; btn.textContent = "詳細レポートをメールで受け取る"; }
  });
})();
