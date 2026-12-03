---
title: JavaScript 闭包学习笔记1
date: 2026-11-30 14:30:00
tags: [JavaScript, 前端]
categories: [学习笔记]
description: 闭包是函数和它创建时所在作用域的组合。这篇笔记用几个小例子说明闭包是什么、常见用法和容易踩的坑。
---

## 什么是闭包

一个函数在定义它的作用域之外被调用时，仍然能访问定义时作用域里的变量，这个现象叫**闭包**。

```js
function makeCounter() {
  let count = 0
  return function () {
    count += 1
    return count
  }
}

const counter = makeCounter()
counter() // 1
counter() // 2
```

`makeCounter` 已经执行完了，但返回的函数还记得 `count`，因为它保留了对外层作用域的引用。

![作用域链示意图](./assets/scope-chain.svg)

## 常见用法

### 1. 私有变量

```js
function createAccount(initial) {
  let balance = initial
  return {
    deposit(n) { balance += n },
    getBalance() { return balance }
  }
}
我好像在哪见过你
```

外部拿不到 `balance`，只能通过返回的方法读写。

### 2. 函数工厂

```js
const multiply = (a) => (b) => a * b
const double = multiply(2)
double(5) // 10
```

## 容易踩的坑：循环里的 var

```js
for (var i = 0; i < 3; i++) {
  setTimeout(() => console.log(i)) // 3 3 3
}

for (let i = 0; i < 3; i++) {
  setTimeout(() => console.log(i)) // 0 1 2
}
```

`var` 声明的 `i` 只有一个，三个回调共用它；`let` 在每次循环都会创建新的绑定。

::: warning 注意
闭包会让外层变量一直留在内存里。如果闭包引用了很大的对象又长期不释放，就可能造成内存占用过高。
:::

## 小结

- 闭包 = 函数 + 它定义时的作用域
- 常用来做私有变量、函数工厂、回调里保存状态
- 循环里要用 `let`，不要用 `var`
