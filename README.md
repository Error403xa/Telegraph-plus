# Telegraph++

> telegra.ph

我很喜欢Telegraph，这个项目是它的增强版

## 概括

- **开袋即食,自动保存**
- **扩展**：支持标题、副标题、引用、强调引用、加粗、斜体、链接、下划线、荧光笔、删除线和插入图片
- **媒体**：图片可直接上传,粘贴或拖入；YouTube、Vimeo、Twitter/X、Telegram 链接可嵌入
- **数学**：公式 标尺 函数图像 曲面 极坐标 参数方程
- **响应式布局**
- **明暗主题切换**

## 数学

- **`f(x)`**：把选中的表达式原地渲染成排版公式。
- **插入图像**：识别为函数后，在下方插入可交互的函数图像。

<p align='center'>
  <img src='./2.png' width='48%' alt='选中表达式并原地渲染成排版公式'>
  <img src='./4.png' width='48%' alt='通过指数标尺调整公式指数'>
</p>
<p align='center'>
  <img src='./3.png' width='48%' alt='插入二维函数图像'>
  <img src='./1.png' width='48%' alt='插入三维函数曲面'>
</p>

可以直接识别：

```text
y=x^3
y = x^3
y=x³
f(x)=x^3
y=2x+1
y=sin(x)
y=sqrt(x)
y=1/x
y=exp(x)
y=log(x)
`y=x^3`
$y=x^3$
$$y=x^{3}$$
```

支持隐式乘法、unicode数学字母、`pow(x,3)`、`x**3`

```text
r=a(1-sinθ)                      
x=a(1-sinθ)cosθ; y=a(1-sinθ)sinθ  
z=sin(x)cos(y)                    
z=f(x,y)=sin(x)cos(y)             
f(x,y)=x^2+y^2                    
```


## 测试


```bash
bun install --frozen-lockfile
bun run dev
```

打开：

```text
http://localhost:5173
```

### 跑

```bash
bun run build
bun run start
```

记笔记、讲义、实验记录、产品文档、资料 **Telegraph++适合你**

---

**Telegraph++** · 开始创作
