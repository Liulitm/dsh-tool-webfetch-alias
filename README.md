# dsh-tool-webfetch-alias

> 开发说明：本插件由 DeepSeek 开发，代码没有经过人类审查或手动修改。
>
> Development note: this plugin was developed by DeepSeek; the code has not been reviewed or manually edited by humans.

注册一个 `webfetch` 工具，把调用转给宿主的 `web_fetch`。模型有时会输出 `webfetch`，而宿主注册的是 `web_fetch`，拼错名字会得到 `UNKNOWN_TOOL`。插件把拼法注册成真工具，执行时按正式名字回到工具注册表，校验、提供方、超时、提示和结果渲染都沿用 `web_fetch` 自己的实现。

## 参数

只有 `url`，字符串，必填。

## 版本兼容

宿主的工具执行接口有三代形状。插件按宿主实际提供的方法判断，不读 DSH 版本号：

- 有 `setRoot` 时（0.2.3-alpha.2 起，含 0.3.0-rc.5）走整批调用，并传 `toolStep`。
- 有 `setExecutor` 和 `executable` 时（0.2.2-rc.1 的整批接口）走整批调用，并传 `toolSet`。
- 都没有时（0.2.1-rc.2 及更早）走单次调用。

同一份源码在不同 DSH 版本上各自生效，不需要跟着升级。

限制：`ctx.tools.execute()` 只执行模型直接调用的根条目。0.2.3-alpha.2 起，PTC 根注册表下直接条目只有 `run_code`，`web_fetch` 只作为程序绑定存在，别名转发会被拒绝，所以 PTC 模式不可用。

## 生效范围

插件挂在宿主平面，使用原生根注册表时所有会话和智能体预设都能用（PTC 模式的限制见上一节）。在 profile 的 `cordis.patch.yml` 里把这一行设为 `disabled: true` 即可停用：

```yaml
- id: tool-webfetch-alias
  disabled: true
```

## 安装

```
dsh plugin --profile desktop add dsh-tool-webfetch-alias
```

从本地目录安装：

```
dsh plugin --profile desktop add D:\dsh-plugins\dsh-tool-webfetch-alias
```

## 许可证

MIT。
