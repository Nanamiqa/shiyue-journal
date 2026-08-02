# 拾页

一个本地优先的数字拼贴手帐。可以在固定纸张上自由添加文字、照片、贴纸和纸胶带，调整元素的位置、大小、角度、层级与透明度，并导出高清 PNG。

## 已实现

- 多页面手帐与页面缩略图
- 照片及图片贴纸导入
- 可编辑文字、贴纸、纸胶带和自由画笔
- 拖拽、缩放、旋转、复制、删除及图层调整
- 纸张与元素颜色设置
- IndexedDB 本机自动保存
- 高清 PNG 导出
- 桌面与移动端自适应界面

## 本地运行

需要 Node.js `>=22.13.0`。

```bash
npm install
npm run dev
```

正式构建：

```bash
npm run build
```

GitHub Pages 静态构建：

```bash
npm run build:pages
```

在线地址：[https://nanamiqa.github.io/shiyue-journal/](https://nanamiqa.github.io/shiyue-journal/)
