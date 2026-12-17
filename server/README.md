# RiffLab 本機 AI 分軌伴隨服務（Meta Demucs 6 軌）

讓網頁版（包含 GitHub Pages 線上版）可以對任意 YouTube 連結進行 **AI 6 軌分離**：
`guitar`（吉他）、`vocals`（人聲）、`drums`（鼓組）、`bass`（貝斯）、`piano`（鋼琴）、`other`（其他）。

## 啟動方式（Mac）

```bash
chmod +x server/start.sh
./server/start.sh
```

啟動後會監聽在 `http://127.0.0.1:8765`。打開 https://dexterliu1214.github.io/guitar-trainer/ 並貼上任何 YouTube 連結，點選「**AI 拆軌（過濾吉他）**」即可。

- 分軌結果會自動快取在 `server/cache/`，同一首歌之後秒開不重算。
- 首次執行 Demucs 時會自動下載 `htdemucs_6s` 模型（約 55 MB）。
