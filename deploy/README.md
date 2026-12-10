# 独立发布产品、运营后台和账本

同一仓库构建三个进程。产品保留画布、创作 API 和供应商适配器。运营后台提供登录、看板、预览以及经营数据同步入口。账本服务独占原有 SQLite 数据库，提供版本化的内部 HTTP 接口。

| 服务 | 默认监听 | 服务配置样例 | 持久数据 |
| --- | --- | --- | --- |
| product | 127.0.0.1:3000 | [产品配置](../.env.example) | 每个产品副本自己的用量发送队列 |
| operations | 127.0.0.1:3101 | [后台配置](../apps/operations/.env.example) | 会话和经营数据由账本保存 |
| ledger | 127.0.0.1:3102 | [账本配置](../apps/ledger/.env.example) | operations.sqlite 及 WAL |

将产品域名代理到 product，运营域名代理到 operations，各自设置完整的 `LUMINAFLOW_ORIGIN` 并保留 Host。运营人员从后台域名的首页进入。运营后台会话 Cookie 限于其主机，跨来源请求会被拒绝。私有账本默认监听回环地址；分机部署时使用私网受限监听和 TLS 服务地址。产品只持有用量服务密钥，后台持有后台服务密钥，账本验证两者。分别生成两个至少 32 字符的不同密钥，并在对应进程配置一致的值。真实报表及运营写入还需管理员会话，经营同步需单独的同步密钥。

## 构建和启动

在与目标服务器相同的操作系统和 CPU 架构上，用 Node.js 22.19 或更高版本和 `npm ci` 安装构建环境。每条命令只构建指定服务。用 Git 提交号或发布号替换下面的版本。相同服务的版本目录不可覆盖。

```sh
npm run release -- ledger v1
npm run release -- product v1
npm run release -- operations v1
```

产物位于 `releases/<服务>/<版本>/`，可通过 `LUMINAFLOW_RELEASE_DIR` 指定输出根目录。完整复制该目录到目标机，保留子目录及符号链接。产物包含运行代码和静态资源，运行时需要 Node.js，产品视频合成还需要 ffmpeg。为每个进程单独加载环境配置后，用 `node /路径/版本/start.cjs` 启动。产品和账本的两个 SQLite 路径都指向发布目录之外的持久磁盘。多产品副本使用各自独立并跨重启保留的发送队列，发送方标识保存在队列文件内。

本地开发仍可用 `npm run dev` 启动产品。需要完整联调时，为各进程分别载入其配置，运行 `npm run build:ledger && npm run start:ledger`、`npm run dev`、`npm run dev:operations`。发送队列本地开发默认在仓库的 `.luminaflow` 目录。

## 独立上线和回滚

仓库提供 Linux/systemd 的启动模板与切换脚本。首次安装时创建 `luminaflow-product`、`luminaflow-operations`、`luminaflow-ledger` 三个服务账户和对应组。为产品及账本分别建立归其账户所有的持久目录，权限设为 0700。将三个环境文件放在 `/etc/luminaflow/<服务>.env`，权限设为 0600 并由 root 持有。将 [服务模板](luminaflow@.service) 安装到 `/etc/systemd/system/`，确保 systemd 的 PATH 能找到所需版本的 node，执行 `systemctl daemon-reload`。

将每个只读发布包放在 `/srv/luminaflow/releases/<服务>/<版本>/`，赋予对应服务账户读取权限。以具备发布权限的账户运行 [切换脚本](activate.sh)，首次按 ledger、product、operations 的顺序激活，按需为三个单元启用开机启动。

```sh
./deploy/activate.sh operations v2
systemctl status luminaflow@operations
# 回滚到已保留的后台包
./deploy/activate.sh operations v1
```

脚本核验产物的服务名及版本，原子切换该服务的 current 链接，并只重启对应的 systemd 单元。发布流水线按服务分别调用构建、上传、激活三步。普通看板页面或交互变更只发布 operations。涉及新账本字段或内部接口时，先发布兼容当前 v1 客户端的账本，再发布使用新字段的应用。回滚应用使用旧包，保留当前账本、发送队列和服务密钥。

## 从原有单应用迁移

1. 确认原部署实际使用的数据库绝对路径。原默认值为原进程工作目录下的 `.luminaflow/operations.sqlite`。先做 SQLite 一致性备份，保留原管理员密钥和同步密钥。
2. 在原数据库所在主机启动账本服务，显式指定该数据库并配置目录访问权限。新版本在原表之外增加发送确认与异步回执关联表。若迁移数据库到新主机，先停止旧写入，再转移完整的一致性备份并核对已有用量、客户和收支，避免新旧部署分别写入不同的库。
3. 启动独立后台，在新域名重新登录并核对原有报表。外部经营数据推送地址切换到后台域名的 `/api/integrations/commerce`，保留原来源及事件编号。再把产品域名切换到产品发布包，确认新创作请求进入同一本账。
4. 产品先持久记录请求、模型提交及回执，再按发送方序号分批传输。账本在同一事务内更新记录和确认序号。产品收到确认后清除已发送事件，断线及重启会续传。账本正常时通常在数秒内可查。产品磁盘不可写时会记录错误，已付费创作结果仍返回用户；应监控两个持久目录的磁盘空间及服务日志。

## 验收

`npm test` 检查业务、鉴权及计量逻辑。`npm run test:deployment` 在临时目录独立构建产品、账本和两个后台版本，启动真实服务进程并使用隔离的供应商和账本。测试在后台停止、升级和回滚时发起创作，检查产品与账本进程、调用数、Token 数以及会话；还会在账本离线期间重启产品，核对重新连接后无遗漏或重复。
