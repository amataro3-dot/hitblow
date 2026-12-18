# Hit & Blow(Muddy's Games)

相手のひみつの数字を当てる、2人用のオンライン数字当て対戦ゲーム。ひとりで練習モードつき。

- 公開先: https://muddys-games.com/hitblow/ (リポジトリ名 `hitblow` で GitHub Pages)
- ファイル: `index.html` / `style.css` / `game.js` / `paper.js`(ノート風の手描きの部品) / `i18n.js`(日本語・英語・韓国語) / `backguard.js` / `config.js`(専用の Firebase プロジェクト `hitblow-598dd`)
- 見た目はノート風(ペーパーゲームシリーズ。v=17〜)。字は Google Fonts のユセイマジック・Caveat・Gamja Flower(韓国語のハングル)
- 遊び方ページ: サイト側の `howto-hitblow.html`

## Firebase のルールに足すもの(公開前に必須)

専用プロジェクト `hitblow-598dd` の Realtime Database → ルール に、下の2つを入れる(いちばん外側は `".read": false, ".write": false`)。

```json
"hitblow-rooms": {
  "$code": {
    ".read": "auth != null",
    ".write": "auth != null && ((!data.exists() && !newData.child('players').exists()) || data.child('players').child(auth.uid).exists())",
    ".validate": "$code.matches(/^[0-9]{4}$/)",
    "players": {
      "$pid": {
        ".write": "auth != null && $pid === auth.uid",
        ".validate": "newData.hasChild('name') && newData.child('name').isString() && newData.child('name').val().length <= 20"
      }
    }
  }
},
"hitblow-secrets": {
  "$code": {
    "$uid": {
      ".read": "auth != null && auth.uid === $uid",
      ".write": "auth != null && auth.uid === $uid",
      ".validate": "newData.isString() && newData.val().matches(/^[0-9]{3,4}$/)"
    }
  }
}
```

- `hitblow-secrets` は、ひみつの数字を本人しか読めないようにするため。
  判定は数字を持っている本人のスマホが行うので、相手からは数字が見えない。

## データの形

- `hitblow-rooms/<部屋コード>`: state(lobby→game)、n(けた数)、round、players、fs・fn(待ちあいの席・けた数)、fl/<A〜D>(フロアごとの試合: set→play→end、guesses、first、turn、last、winner、reveal、memo)
- `fl/<F>/memo/<uid>`: 試合が終わったときに送るメモ("1x3x7o" のような形)。結果の画面で2人のメモを見せる(試合中は送らない)
- `hitblow-secrets/<部屋コード>/<uid>`: ひみつの数字
- 先攻が当てたら、後攻に最後のチャンス(`last`)。後攻も当てたら引き分け。
