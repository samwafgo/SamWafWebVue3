# SamWafWebVue3

SamWaf 管理端前端（Vue3 重构版，基于 TDesign Vue Next）。

> [!IMPORTANT]
> **前端版本定位与同步说明 / Frontend Status & Sync Notice**
>
> - **中文**：
>   1. **当前正式版资源（Vue 2）**：目前打包内置在 [SamWaf](https://github.com/samwafgo/SamWaf) 正式发行版资源中的前端是 [SamWafWeb](https://github.com/samwafgo/SamWafWeb)（Vue 2）。
>   2. **备用版本（Vue 3）**：本项目（`SamWafWebVue3`）目前处于**备用状态**，为将来整体迁移并使用 Vue 3 最新特性而准备。
>   3. **双端同步规范**：在修改 [SamWafWeb](https://github.com/samwafgo/SamWafWeb)（Vue 2）时，请**顺便将对应改动同步到本项目（Vue 3）**，保持双端功能一致；如果希望本项目的改动立即进入当前 SamWaf 正式发行版，也请同步至 [SamWafWeb](https://github.com/samwafgo/SamWafWeb)。
>
> - **English**:
>   1. **Current Bundled UI (Vue 2)**: The frontend currently bundled inside official [SamWaf](https://github.com/samwafgo/SamWaf) releases is [SamWafWeb](https://github.com/samwafgo/SamWafWeb) (Vue 2).
>   2. **Standby Version (Vue 3)**: This repository (`SamWafWebVue3`) is currently on **standby**, prepared for a future full migration to Vue 3 and its latest features.
>   3. **Sync Guideline**: When making changes to [SamWafWeb](https://github.com/samwafgo/SamWafWeb) (Vue 2), please **also port the corresponding changes to this repository (Vue 3)** to keep both frontends aligned. Likewise, if you want changes made here to appear immediately in current SamWaf releases, please mirror them to [SamWafWeb](https://github.com/samwafgo/SamWafWeb).

## QuickStart

1.
```
npm install
```

2.
```
npm run dev
```

3.
```
npm run build
```

## 图标资源（离线部署必读）

`<t-icon name="xxx">` 默认会去腾讯 CDN（`tdesign.gtimg.com`）拉 SVG sprite，内网/离线环境拉不到就图标空白。
本项目已把 sprite 落到 `public/assets/tdesign-icons/<版本>/`（**必须放 assets/ 下面**：SamWaf 后端只把 `dist/assets` 挂成静态目录，其余路径会被 SPA 兜底返回 index.html），构建时由 `build/vite-plugin-tdesign-local-icons.mjs`
把包里写死的 CDN 常量替换成本地路径，产物不再依赖外网。

**升级 `tdesign-vue-next` / `tdesign-icons-vue-next` 之后要重新同步一次**（CDN 地址里的版本号写死在包源码里，升级就会变）：

```
npm run sync:icons                     # 同步 <t-icon> 用的 SVG sprite
npm run sync:icons -- --with-iconfont  # 顺带同步 <t-iconfont> 的字体（默认不同步，项目没用到）
npm run sync:icons -- --check          # 只检查不下载，缺文件时非 0 退出（CI 用）
```

忘了跑也不会静默出问题：本地文件对不上时 `npm run build` / `npm run dev` 会直接报错并提示这条命令。
旧版本目录会在同步时自动清理。


# License
SamWaf is licensed under the Apache License 2.0. Refer to [LICENSE](./LICENSE) for more details.

For third-party software usage notice:

TDesign (https://github.com/Tencent/tdesign-vue-next-starter).

# Contribution
Thanks for the following contributors!

<a href="https://github.com/samwafgo/SamWafWebVue3/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=samwafgo/SamWafWebVue3" />
</a>

---

## 版权与协议 / Copyright & License

- **SamWafWebVue3** —— Apache License 2.0，详见 [LICENSE](./LICENSE)。
- **TDesign Vue Next**（腾讯 TDesign 团队，Copyright © Tencent）—— 本项目基于 [tdesign-vue-next-starter](https://github.com/Tencent/tdesign-vue-next-starter) 构建，遵循 **MIT 协议**（https://github.com/Tencent/tdesign-vue-next-starter/blob/main/LICENSE）。
