# 用 systemd 常駐

不用 Docker 時，可以把 bot 註冊成 systemd 服務：開機自動啟動、當機自動重啟。

建議用**專用帳號**執行：安裝腳本會建立系統使用者 `claude-bridge`，bot 和 Claude 都以這個帳號執行。資料庫、Claude Code 的對話紀錄與記憶、Claude 改過的檔案都屬於這個帳號，Claude 也碰不到你家目錄裡的其他東西。

只是想在自己電腦上讓 bot 一直開著，可以改用[以自己的帳號執行](#以自己的帳號執行)。

## 安裝

需要：Linux 和 systemd、可以用 `sudo` 的帳號、node 26 以上和 pnpm（照[快速開始](./getting-started#_1-準備環境)安裝，nvm 也可以）。建議另外裝好 git，Claude Code 的工具會用到。

在 repo 裡以**你自己的帳號**執行，不要用 `sudo` 執行腳本。腳本需要 root 的步驟會自己詢問 `sudo` 密碼：

```sh
deploy/systemd/install.sh
```

腳本會做這些事：

1. 用你的 node 和 pnpm 打包程式（`pnpm build` 加 `pnpm deploy --prod`）
2. 建立系統使用者 `claude-bridge`，家目錄是 `/var/lib/claude-bridge`，不能登入
3. 把程式和目前用的 node 複製到 `/opt/claude-bridge`，擁有者是 root，bot 不能修改自己
4. 建立資料目錄 `/var/lib/claude-bridge`，擁有者是 `claude-bridge`
5. 建立設定目錄 `/etc/claude-bridge`，`claude-bridge` 只能讀不能改
6. 檢查 `config.yaml` 裡的 `chatSandboxDir`、`workspaceRoots` 是不是 `claude-bridge` 能用的目錄
7. 安裝 `/etc/systemd/system/claude-bridge.service`，並設成開機啟動

第一次安裝時，腳本會從範例建立 `config.yaml` 和 `.env`，然後先不啟動。填好設定再啟動：

```sh
sudoedit /etc/claude-bridge/config.yaml   # owners 填你的 <平台>:<使用者 ID>
sudoedit /etc/claude-bridge/.env          # bot token，以及 Claude 的登入方式（見下一節）
sudo systemctl start claude-bridge
journalctl -u claude-bridge -f            # 看到平台連線成功就完成了
```

設定的寫法見[設定說明](./configuration)。範例裡的 `chatSandboxDir` 和 `workspaceRoots` 已經改成 `/var/lib/claude-bridge/chat-sandbox` 和 `/var/lib/claude-bridge/projects`。

### 腳本參數

| 參數 | 用途 |
|---|---|
| `--config <檔案>` | 用現有的 `config.yaml` 當初始設定（已經裝過時忽略） |
| `--env <檔案>` | 用現有的 `.env` 當初始設定（已經裝過時忽略） |
| `--data <目錄>` | 複製現有的資料目錄（`bridge.db`），沿用頻道設定、session 和費用紀錄。已經有資料庫時忽略 |
| `--no-start` | 只安裝，不啟動也不重新啟動 |

## Claude 的登入方式

`claude-bridge` 是新帳號，沒有你的 Claude Code 登入。選一種方式：

| 方式 | 做法 |
|---|---|
| API key（依用量計費） | 到 [Claude Console](https://platform.claude.com/) 建立，在 `/etc/claude-bridge/.env` 填 `ANTHROPIC_API_KEY=sk-ant-...` |
| Claude 帳號（訂閱額度） | 在有安裝 Claude Code 的電腦執行 `claude setup-token`，依指示登入後會印出一組 token，在 `/etc/claude-bridge/.env` 填 `CLAUDE_CODE_OAUTH_TOKEN=...` |
| 以 `claude-bridge` 身分登入 | 執行下面的指令打開 Claude Code，用 `/login` 登入後離開。登入資訊存在 `/var/lib/claude-bridge/.claude` |

```sh
sudo -u claude-bridge -H sh -c 'cd && exec /opt/claude-bridge/app/node_modules/.pnpm/node_modules/@anthropic-ai/claude-agent-sdk-linux-*/claude'
```

改完 `.env` 要 `sudo systemctl restart claude-bridge` 才會生效。

## 工作目錄

Claude 只能在 `claude-bridge` 有讀寫權限的目錄工作。`/coffee cwd set` 指定的目錄除了要在 `workspaceRoots` 底下，也要讓這個帳號能用。

最簡單的做法是把專案放在 `/var/lib/claude-bridge/projects`：

```sh
sudo -u claude-bridge git clone https://github.com/you/app.git /var/lib/claude-bridge/projects/app
```

想讓 Claude 在你家目錄裡的專案工作，例如 `/home/you/projects`，要開放權限給 `claude-bridge`：

```sh
sudo setfacl -m u:claude-bridge:x /home/you   # 只能穿過家目錄，看不到裡面有什麼
sudo setfacl -R -m u:claude-bridge:rwX -m d:u:claude-bridge:rwX /home/you/projects
```

然後把這個目錄加進 `/etc/claude-bridge/config.yaml` 的 `workspaceRoots`，再重新啟動。Claude 在那裡建立的檔案擁有者會是 `claude-bridge`。

服務設了 `ProtectSystem=full`，`/usr`、`/boot`、`/etc` 對 bot 是唯讀的，所以這些路徑底下的目錄不能當工作目錄。

## 從本機執行改成服務

原本用 `pnpm start` 在自己帳號下執行的話，可以把設定和資料帶過去：

1. 停掉原本的 bot
2. 在 repo 裡執行：

   ```sh
   deploy/systemd/install.sh --config config.yaml --env .env --data data
   ```

3. 腳本如果警告 `claude-bridge cannot use ...`，代表 `config.yaml` 裡的目錄還指向你的家目錄。用 `sudoedit /etc/claude-bridge/config.yaml` 把 `chatSandboxDir` 改成 `/var/lib/claude-bridge/chat-sandbox`，`workspaceRoots` 照[工作目錄](#工作目錄)處理
4. 照[Claude 的登入方式](#claude-的登入方式)設定登入，再 `sudo systemctl restart claude-bridge`

頻道設定、使用者名單和費用紀錄會留著。Claude Code 的對話紀錄存在你自己的 `~/.claude`，不會帶過去，所以各頻道的下一則訊息會開始新的對話。

## 日常操作

| 要做的事 | 指令 |
|---|---|
| 看狀態 | `systemctl status claude-bridge` |
| 看 log | `journalctl -u claude-bridge -f` |
| 重新啟動（改了設定之後） | `sudo systemctl restart claude-bridge` |
| 停止 | `sudo systemctl stop claude-bridge` |
| 改設定 | `sudoedit /etc/claude-bridge/config.yaml`、`sudoedit /etc/claude-bridge/.env` |
| 更新到新版 | `git pull` 後再執行一次 `deploy/systemd/install.sh` |

重新執行安裝腳本只會換掉 `/opt/claude-bridge` 的程式和服務設定檔，`/etc/claude-bridge` 和 `/var/lib/claude-bridge` 不會動，最後會自動重新啟動服務。

| 位置 | 內容 | 擁有者 |
|---|---|---|
| `/opt/claude-bridge` | 程式和 node | root |
| `/etc/claude-bridge` | `config.yaml`、`.env` | root（`claude-bridge` 群組可讀） |
| `/var/lib/claude-bridge/data` | 資料庫 | `claude-bridge` |
| `/var/lib/claude-bridge/.claude` | Claude Code 的對話紀錄、記憶、登入資訊 | `claude-bridge` |
| `/var/lib/claude-bridge/chat-sandbox`、`projects` | 純聊天模式的工作目錄、預設的專案目錄 | `claude-bridge` |

## 移除

```sh
sudo systemctl disable --now claude-bridge
sudo rm /etc/systemd/system/claude-bridge.service
sudo systemctl daemon-reload
sudo rm -rf /opt/claude-bridge
# 連設定和資料一起刪除（無法復原）：
sudo rm -rf /etc/claude-bridge /var/lib/claude-bridge
sudo userdel claude-bridge
```

## 以自己的帳號執行

不想建立新帳號時，可以用 systemd 的「使用者服務」：bot 以你的帳號執行，沿用你的 Claude Code 登入，也能直接在你的專案裡工作。

1. 先照[快速開始](./getting-started)確認 `pnpm start` 能正常執行，然後 `Ctrl+C` 停掉
2. 查出 node 的完整路徑：

   ```sh
   which node
   ```

3. 建立 `~/.config/systemd/user/claude-bridge.service`，把兩個路徑換成你的：

   ```ini
   [Unit]
   Description=Claude Chat Bridge
   After=network-online.target

   [Service]
   WorkingDirectory=/home/you/claude-chat-bridge
   ExecStart=/home/you/.nvm/versions/node/v26.0.0/bin/node --env-file=.env --enable-source-maps apps/bot/dist/index.js
   Restart=on-failure
   RestartSec=5
   KillSignal=SIGTERM
   TimeoutStopSec=50

   [Install]
   WantedBy=default.target
   ```

4. 啟用並啟動：

   ```sh
   systemctl --user daemon-reload
   systemctl --user enable --now claude-bridge
   loginctl enable-linger "$USER"   # 登出後也繼續執行
   ```

| 要做的事 | 指令 |
|---|---|
| 看狀態 | `systemctl --user status claude-bridge` |
| 看 log | `journalctl --user -u claude-bridge -f` |
| 重新啟動 | `systemctl --user restart claude-bridge` |
| 停止 | `systemctl --user stop claude-bridge` |

更新時照[維運](./operations#更新到新版)的步驟重新打包，再重新啟動。
