"use strict";
// 面板與工作列長條需要的動作。網頁端只能呼叫這幾個，拿不到其他能力。
const { contextBridge, ipcRenderer } = require("electron");
const listen = (channel) => (handler) => ipcRenderer.on(channel, (event, data) => handler(data));
contextBridge.exposeInMainWorld("aiqDesktop", {
  resize: (height, extra) => ipcRenderer.send("aiq:resize", height, extra),
  hide: () => ipcRenderer.send("aiq:hide"),
  pin: (value) => ipcRenderer.send("aiq:pin", value),
  getState: () => ipcRenderer.invoke("aiq:getState"),
  set: (settings) => ipcRenderer.invoke("aiq:set", settings),
  act: (name, value) => ipcRenderer.invoke("aiq:act", name, value),
  file: (op, text) => ipcRenderer.invoke("aiq:file", op, text),
  onState: listen("aiq:state"),
  onFocusVendor: listen("aiq:focus"),
  onStrip: listen("aiq:strip"),
  onQuota: listen("aiq:quota"),
  strip: (action, vendor) => ipcRenderer.send("aiq:stripAct", action, vendor),
});
