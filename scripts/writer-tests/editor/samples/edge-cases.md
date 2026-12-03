---
title: 编辑器测试用的边角写法
---

# 一级标题

## 二级标题 {#custom-id}

### 三级标题

#### 四级标题

普通段落，**加粗**、*斜体*、~~删除线~~、`行内代码`、[链接](https://vitepress.dev/zh/ "标题")和 [相对链接](/posts/hello-world)。
第二行是软换行，接着是硬换行  
这一行在硬换行后面。反斜杠硬换行\
也可以。

中文标点旁的加粗：**注意：**这里要小心。还有 *斜体*后面紧跟中文、***又粗又斜***、**粗体里有 *斜体* 嵌套**。

转义字符：\*不是斜体\*、\_不是\_、a\_b、snake_case、1\. 不是列表、\# 不是标题、\[不是链接\](x)、价格 \$5 和 \$6、反斜杠 C:\Users\name。

单个波浪线 1~3 天和 5~7 天不是删除线，~~两个才是~~。

实体：&copy; 2026 &amp; &lt;div&gt; &nbsp;空格 &#x4E2D;&#25991; &hearts; &unknownentity;

网址直接写：https://github.com/vuejs/core 和 <https://vitepress.dev>，邮件 someone@example.com。

行内公式 $a^2 + b^2 = c^2$，带转义的 $\$5$，不是公式的 $ 5 $ 和 $5$1，以及 $$不是公式$$。

![行内图片](/img/a.webp) 在文字中间，还有带链接的图片：[![徽章](https://img.shields.io/badge/a-b-blue)](https://example.com)。

* 星号列表
* 第二项
    * 缩进四格的嵌套

+ 加号列表

1. 有序列表
2. 第二项
   1. 嵌套有序
   2. 嵌套第二项
3. 第三项

5) 从五开始的列表
6) 用右括号

- 松散列表第一项

- 松散列表第二项

  第二段落

- [ ] 博客不支持待办，这里是普通文字
- [x] 这个也是

- 列表项里有代码：
  ```js
  console.log(1)
  ```
- 列表项里有引用
  > 引用内容

> 引用第一段
>
> 引用第二段
>
> > 嵌套引用

> 懒惰续行的引用
继续上一行

```
没有语言的代码块
```

```ts:line-numbers {1}
const a = 1
```

```vue-html
<div>{{ msg }}</div>
```

````md
```js
嵌套的围栏
```
````

~~~python
print("波浪线围栏")
~~~

    缩进代码块
    第二行

---

***

| 左对齐 | 居中 | 右对齐 | 默认 |
| :--- | :---: | ---: | --- |
| `a|b` | **粗** | 3 | [链](x) |
| 空 |  | \| 竖线 | 4 |

::: tip
没有标题的提示
:::

::: warning 警告标题
里面有列表：

- 一
- 二
:::

::: danger 危险
```bash
rm -rf /
```
:::

::: info 信息 **带格式**
信息内容
:::

::: details 点击展开 {open}
折叠的内容
:::

:::: tip 外层
外层内容

::: warning 内层
内层内容
:::
::::

::: raw
<div class="vp-raw">原样容器</div>
:::

::: code-group
```js [config.js]
export default {}
```
:::

:::tip 冒号后不空格
也算提示块
:::

$$
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}
$$

$$E = mc^2$$

段落后面直接跟公式
$$
x + y
$$

<!-- more -->

[[toc]]

<details>
<summary>原生的折叠</summary>

里面是 **Markdown**

</details>

<div align="center">
  <img src="/img/b.webp" width="200">
</div>

<!-- 普通的注释 -->

<script setup>
const x = 1
</script>

[引用链接][ref] 和 [ref]。

[ref]: https://example.com/ref "引用"

> [!TIP]
> GitHub 风格的提示

<<< @/posts/hello-world.md

最后一段，后面没有空行。
