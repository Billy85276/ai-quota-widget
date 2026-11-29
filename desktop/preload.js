"use strict";
// 面板需要的三個動作：跟著內容調高度、收進系統匣、固定不收起。
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("aiqDesktop", {
  resize: (height) => ipcRenderer.send("aiq:resize", height),
  hide: () => ipcRenderer.send("aiq:hide"),
  pin: (value) => ipcRenderer.send("aiq:pin", value),
  getTray: () => ipcRenderer.invoke("aiq:getTray"),
  setTray: (settings) => ipcRenderer.invoke("aiq:setTray", settings),
});
