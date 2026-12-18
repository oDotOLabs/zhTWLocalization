# zhTWLocalization

把虛幻引擎內建的 `zh-Hans` 編輯器語系檔轉成正體中文 `zh-Hant`，全部封裝在這個外掛內。

## 外掛內容

- `zhTWLocalization.uplugin`：Editor 模組，`LoadingPhase` 為 `PostConfigInit`
- `Source/zhTWLocalization`：啟動時把外掛的 `Content/Localization/<Target>` 注入記憶體中的 `GEditorIni`，讓編輯器語言選單與文字本地化找得到 `zh-Hant`
- `Content/Localization`：由 `Tools` 轉換產生的 6 組 `.locres`（Category / Editor / Engine / Keywords / PropertyNames / ToolTips），因各引擎版本內容未必一致，不進版控
- `Tools/`：轉換腳本與人工修正表

外掛位於專案 `Plugins/` 底下，預設啟用；不需要修改專案 `.ini` 或 `.uproject`。語系路徑只在執行期注入，不會寫回設定檔。

## 重新產生語系檔

首次 clone 後需先執行以下指令產生語系檔。`.locres` 是編譯產物且不進版控，不直接手改。人工修正寫在 `Tools/overrides.json`，重新執行轉換就會套用，並覆寫外掛內 `Content/Localization` 的檔案。

```powershell
cd Plugins\zhTWLocalization\Tools
npm install
node convert-locres.js
```

- 第一個參數可覆寫引擎 Localization 路徑（預設 `D:/UE_5.8/Engine/Content/Localization`）
- 第二個參數可覆寫輸出路徑（預設外掛的 `Content/Localization`）
- 轉換後會驗證輸出 locres 可讀回，且 entry 區塊與來源完全一致
- 重開編輯器後生效

## overrides.json

```json
{
  "terms": [
    { "from": "視口", "to": "視埠" },
    { "from": "撤銷", "to": "復原", "target": "Editor" }
  ],
  "exact": [
    { "from": "原始簡中字串", "to": "指定繁體字串" }
  ]
}
```

- `terms`：OpenCC 轉換後做子字串替換；同一組內長詞優先，target 專屬詞先於全域詞
- `exact`：原始簡中字串整句完全相符時直接取代，優先於 `terms`
- `target` 可省略或填 `*`（全部類別），或 `Category` / `Editor` / `Engine` / `Keywords` / `PropertyNames` / `ToolTips`
- `from` 與 `to` 不可為空，同一個 `target` 下 `from` 不可重複
- 執行後會列出每條規則的命中次數；`hits=0` 代表沒套用到任何字串，可用來抓錯字

## 找字串

要查目前某個詞出現在哪裡，可先用引擎的 `ExtractLocRes` 匯出成 CSV（含 Namespace / Key / SourceStringHash / LocalizedString）再搜尋。注意匯出的 CSV 是唯讀檢查用，不要拿它當修改來源，修正一律進 `Tools/overrides.json`。

## 切換語言

編輯器已啟動後，若外掛才第一次編譯載入，需重開編輯器。之後至 `編輯器偏好設定 → 國際化 → 編輯器語言` 選擇中文（繁體），或啟動時加 `-culture=zh-Hant`。
