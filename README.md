# zh-TW Localization

把虛幻編輯器內建的 `zh-Hans` 編輯器語系檔轉成正體中文(繁體中文) `zh-Hant`。

## 外掛內容

- `Content/Localization/`：由 `Tools/` 轉換產生的 6 組 `.locres`（Category / Editor / Engine / Keywords / PropertyNames / ToolTips）
- `Source/zhTWLocalization/`：啟動時把外掛的 `Content/Localization/<Target>` 注入記憶體中的 `GEditorIni`，讓編輯器語言選單與文字本地化找得到 `zh-Hant`
- `Tools/`：轉換腳本與人工修正表

外掛放置於專案 `Plugins/` 底下時，為預設啟用；毋須修改專案 `.uproject` 或 `.ini`。語系路徑只在執行期注入。

## 產生語系檔

```powershell
cd Plugins\zhTWLocalization\Tools
npm install
node convert-locres.js <locres 輸出路徑(預設外掛的 `Content/Localization`)>
```

- 引擎版本及路徑自動從外掛所在專案之 `.uproject` 的 `EngineAssociation` 解析得出

## overrides.json

```json
{
  "terms": [
    { "from": "視口", "to": "視埠" },
    { "from": "撤銷", "to": "復原", "target": "Editor" }
  ],
  "exact": [
    { "from": "撤销", "to": "復原" }
  ]
}
```

- `terms`：OpenCC 轉換後做子字串替換，`from` 要寫**正體**（粗轉後的字串）。同一字串內長詞優先，`target` 專屬詞先於全域詞
- `exact`：原始字串整句相符時直接取代，`from` 要寫**簡體**，優先於 `terms`
- `target` 可省略或填 `*`（全部類別），或 `Category` / `Editor` / `Engine` / `Keywords` / `PropertyNames` / `ToolTips`
- `from` 與 `to` 不可為空，同一個 `target` 下 `from` 不可重複
- 執行後會列出每條規則的命中次數；`hits=0` 代表沒套用到任何字串，可用來抓錯字或確認 `from` 是否寫錯字形

## 找字串

要查目前某個詞出現在哪裡，可先用引擎的 `ExtractLocRes` 匯出成 CSV（含 Namespace / Key / SourceStringHash / LocalizedString）再搜尋。注意匯出的 CSV 是唯讀檢查用，不要拿它當修改來源，修正一律進 `Tools/overrides.json`。

## 切換語言

編譯專案的 C++ 並重開編輯器。之後至 `編輯器偏好設定 -> 通用 - 區域與語言 -> 編輯器語言` 選擇`中文（繁體）`，或啟動時加 `-culture=zh-Hant`。

## 需要知道的事

目前僅為 Windows 平臺作最佳化，不過 Windows 平臺轉換出的 locres 檔案理論上是跨平臺的。
