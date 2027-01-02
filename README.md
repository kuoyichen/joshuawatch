# 錯題本 joshuawatch

拍下考卷、框選錯題，系統會自動辨識完整題目、記錄提交時間、依科目／單元／題型分類，並提供複習功能。

## 功能

- 📷 **拍照或從相簿選取**考卷照片（手機會直接開啟後鏡頭）
- ✂️ **框選錯題範圍**，裁切後的圖片存到 Vercel Blob；同一張考卷可以連續框選多題
- 🧩 **分段框選**：文章和題目中間隔著別題時（例如克漏字），先框文章的一段按「先加入這段」，再框要練習的那一題，會合成一題
- 🔍 **辨識完整題目**：由 Claude（`claude-sonnet-5-5`）讀圖，輸出題目文字、選項、相關觀念
- 🗂️ **自動分類**：科目、單元、題型（選擇／填充／計算…），可手動修改
- 🕒 **記錄提交日期時間**與每次複習結果，資料存在 Upstash Redis
- 🔁 **複習按鈕**：優先出從沒複習過、上次答錯、最久沒練習的題目；可依科目複習；第 0、1、3、7 天四關都答對即「已精熟」，答錯隔天再練同一關；精熟後練習時答錯，隔天會重新複習
- ✅ **直接算答對**：觀念已經會了、不想花時間算完的題目，按「觀念會了，直接算答對」就記為答對，並顯示答案和解析供核對
- ✍️ **手寫筆記**：複習時整個頁面都可以用觸控筆寫計算過程、畫記號（黑、藍、紅三色加調色盤自選顏色，可調粗細、復原；橡皮擦可選局部或整筆擦除），工具列可以拖到喜歡的位置；筆拖曳是寫字、輕點是選答案，手指照常捲動。還沒交出答案的題目，跳過再回上一題或切走再回來，筆跡和填到一半的答案都還在；交出答案後換題就清空
- 🧑‍🏫 **AI 看解題過程**：提交答案時，AI 會看手寫的計算過程，有問題就順著你寫的步驟講解；沒寫過程或看不懂就省略
- 🔄 **類似題**：第 7 天複習改出觀念相同、內容不同的題目，確認不是記得答案。出題後會另外獨立重算一次並檢查詳解，有問題就不出；國語應用文一律出原題；答錯了隔天換一題新的；需要圖的題目沿用原圖換問法，出不了就維持原題
- 💡 **觀念寶典**：在「新增」選「講義觀念」，框選講義上的觀念，內容轉成文字、附圖從照片截下來；底部「觀念寶典」依科目與章節排在同一頁，一次複習
- 📖 **拍詳解**：題目附有詳解時，到錯題本打開那一題按「拍詳解來替換」，框選詳解後會照原文轉成文字，換掉 AI 生成的詳解；詳解分在不同欄或不同頁時可以框好幾段，依順序接成一份
- 📅 **複習日曆與每日上傳**：首頁看每天有沒有複習（全部做完打勾、沒做完是依完成程度變色的三角形、沒複習打叉），以及每天上傳幾題
- 📈 **每日練習題數**：首頁霧藍色柱狀圖，顯示每天總共做了幾題，往左滑看以前的
- 📋 **每日成果報告**：今日複習完成後，整理答錯的觀念重新提醒、答對的觀念再加固（首頁「今日成果報告」或 `/report`）
- 🔒 選填 `APP_PASSWORD` 讓網站需要密碼才能進入

## 部署到 Vercel

1. 在 Vercel 匯入這個 GitHub repo（Framework 選 Next.js，其餘預設）。
2. 專案的 **Storage** 分頁：
   - 建立 **Blob** store 並連結到專案 → 自動加入 `BLOB_READ_WRITE_TOKEN`。
     Public 或 Private 都可以，程式會自動配合（也可用 `BLOB_ACCESS` 指定）。
   - 從 Marketplace 加入 **Upstash Redis** 並連結到專案 → 自動加入 `KV_REST_API_URL`、`KV_REST_API_TOKEN`。
3. **Settings → Environment Variables** 手動加入：
   - `ANTHROPIC_API_KEY`：到 <https://platform.claude.com/settings/keys> 建立
   - （選填）`APP_PASSWORD`：網站密碼
4. 重新部署（Deployments → Redeploy），讓環境變數生效。

## GitHub Pages 備用版

Vercel 每日部署次數用完時，新版網頁可以先用 <https://kuoyichen.github.io/joshuawatch/>。每次合併到 `main`，`.github/workflows/pages.yml` 會自動更新它。

- 第一次使用：repo 的 **Settings → Pages → Source** 選 **GitHub Actions**，再到 **Actions** 重跑一次「GitHub Pages 備用版」。
- 它只有網頁，題目、照片和辨識都連到 Vercel 上的 API（同一份資料），所以：
  - Vercel 網站本身停擺時，備用版也無法讀寫題目。
  - 改到 `src/app/api` 或 `src/proxy.ts` 的更新，仍要等 Vercel 部署才會生效。
- 沒有複習提醒通知（請在正式網站開啟）；設定了 `APP_PASSWORD` 時無法使用。
- 本機建置：`scripts/build-pages.sh`，輸出在 `out/`。

## 本機開發

```bash
npm install
cp .env.example .env.local   # 填入上面的環境變數（或用 `vercel env pull .env.local`）
npm run dev
```

## 資料結構（Redis）

- `wq:index`：sorted set，成員為錯題 id，分數為建立時間
- `wq:review-days`：set，有複習的日期（首頁複習日曆）；`wq:review-days:unfinished` 是當天到期題目沒做完的日期；`:done`／`:left` 是每天做完／沒做完的題數；`wq:review-days:since` 是開始記錄的日期
- `wq:answers`：sorted set，每次作答一筆「時間戳:錯題 id」（首頁每日練習題數）；`wq:answers:since` 是開始完整記錄的時間
- `wq:concepts`：hash，觀念 id 對應觀念 JSON
- `wq:item:{id}`：錯題 JSON（題目、分類、圖片位置、複習紀錄）
