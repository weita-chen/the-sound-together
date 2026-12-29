# The Sound Together

私人的聆聽與故事收集。參與者不用註冊；主辦人從畫面右下角的小圓環進入。

## AI keys

詩句優先走 xAI Grok（預設模型 `grok-4.5`）。Grok 失敗、逾時，或沒有 `XAI_API_KEY` 時，才改用 Gemini。兩邊都失敗時，沿用原本的備用句子。

1. 在部署環境設定 `XAI_API_KEY`。不要加進前端、不要寫進程式、不要提交到 GitHub。
2. 可選：`XAI_MODEL`。沒設的話使用 `grok-4.5`。
3. 備援：打開 [Google AI Studio](https://aistudio.google.com/apikey)，建立一支 API key，變數名稱一定要是 `GEMINI_API_KEY`。
4. 可選：`GEMINI_MODEL`，沒設的話使用 `gemini-3.5-flash-lite`。
5. 重新部署。之後每位參與者送出名字或文字回答時，會各呼叫一次。伺服器日誌會寫下實際回答的供應商，例如 `[sound-ai] answered grok grok-4.5`。

若網站是接到你自己的 Vercel：Project → Settings → Environment Variables，加上 `XAI_API_KEY` 與 `GEMINI_API_KEY`，環境選 Production（以及 Preview，若要預覽也走同一套供應商）。

同時建議：

- `DATABASE_URL`：Postgres 連線字串。正式環境不要靠暫時的本機資料庫，否則故事不會留下來。
- `VITE_AUTH_ENABLED`：設為 `false`。這個網站用口令保護主辦區，參與者沒有帳號。
- `ORGANIZER_PASSWORD`：可選。若設了，主辦口令以這個為準，不再從網站裡第一次設定。
