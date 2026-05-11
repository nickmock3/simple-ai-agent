# Vite APIレスポンスをストリーミング対応にする

- 要約: Vite開発サーバーのAPI middlewareでWeb `Response` を最後までバッファせず、NDJSONなどのストリームを逐次ブラウザへ転送する。
- 理由: AI tool実行状況はサーバー側で逐次イベント化されているが、Vite middlewareのレスポンス書き出しで最後までまとめられ、UI上ではエージェントターン終了後に一括表示されているため。
- 前提: 既存の`agentChatApi`のNDJSONイベント形式、`ChatPane`のストリーム処理、保存済みtool activity表示は維持する。

## 完了条件

- `application/x-ndjson` を含むWeb `Response` が、Vite middlewareからNodeの`ServerResponse`へ逐次書き出される。
- 通常のJSONレスポンスやヘッダー・ステータスの転送は維持される。
- ストリーム書き出しの単体テストが追加される。
- ブラウザ上でtool実行中表示がエージェントターン完了前に出ることを確認する。

## 完了メモ

- `writeWebResponseToNodeResponse`でWeb `Response.body`をNodeレスポンスへチャンク単位で転送するようにした。
- ブラウザ上の同一オリジン検証ページから`/api/chat/messages`を呼び、`tool-activity`の`running`/`completed`が本文deltaより前に到着することを確認した。
