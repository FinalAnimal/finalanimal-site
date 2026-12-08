"use strict";

var CABLES=CABLES||{};
CABLES.OPS=CABLES.OPS||{};

var Ops=Ops || {};
Ops.Gl=Ops.Gl || {};
Ops.Ui=Ops.Ui || {};
Ops.Mcp=Ops.Mcp || {};
Ops.Anim=Ops.Anim || {};
Ops.Math=Ops.Math || {};
Ops.Vars=Ops.Vars || {};
Ops.Array=Ops.Array || {};
Ops.Local=Ops.Local || {};
Ops.Number=Ops.Number || {};
Ops.String=Ops.String || {};
Ops.Boolean=Ops.Boolean || {};
Ops.Trigger=Ops.Trigger || {};
Ops.Graphics=Ops.Graphics || {};
Ops.Local.Gl=Ops.Local.Gl || {};
Ops.WebAudio=Ops.WebAudio || {};
Ops.Extension=Ops.Extension || {};
Ops.Gl.Matrix=Ops.Gl.Matrix || {};
Ops.Gl.Meshes=Ops.Gl.Meshes || {};
Ops.Gl.Shader=Ops.Gl.Shader || {};
Ops.Gl.Textures=Ops.Gl.Textures || {};
Ops.Local.Audio=Ops.Local.Audio || {};
Ops.Local.Vision=Ops.Local.Vision || {};
Ops.Math.Compare=Ops.Math.Compare || {};
Ops.Gl.ImageCompose=Ops.Gl.ImageCompose || {};
Ops.Graphics.Meshes=Ops.Graphics.Meshes || {};
Ops.Extension.Mediapipe=Ops.Extension.Mediapipe || {};



// **************************************************************
// 
// Ops.Mcp.McpServer
// 
// **************************************************************

Ops.Mcp.McpServer= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"inc_anim_js":"// animated ports: keyframes and easings\n\nconst EASING_NAME_CLIP = \"Clip\";\nconst easingConverter = new CABLES.Anim();\n\n// finds an animatable port (number input) of an op in the patch, returns { port } or { error }\nfunction getAnimatablePort(opId, portName)\n{\n    const targetOp = CABLES.patch.getOpById(opId);\n    if (!targetOp) return { \"error\": \"no op found with id \" + opId };\n\n    const port = targetOp.getPort(portName);\n    if (!port) return { \"error\": \"no port named \\\"\" + portName + \"\\\" on op \" + opId };\n    if (port.direction !== CABLES.Port.DIR_IN || port.type !== CABLES.Port.TYPE_VALUE) return { \"error\": \"port \\\"\" + portName + \"\\\" on op \" + opId + \" is not a number input port, only those can be animated\" };\n\n    return { \"port\": port };\n}\n\n// easing names as shown in the timeline, the anim easing constants are not in the order of Anim.EASINGNAMES.\n// clip easing is left out, it needs a clip anim to work\nfunction easingNames()\n{\n    return CABLES.Anim.EASINGNAMES.filter((n) => n != EASING_NAME_CLIP);\n}\n\nfunction easingByName(name)\n{\n    const names = easingNames();\n    for (let i = 0; i < names.length; i++)\n        if (names[i].toLowerCase() == String(name).toLowerCase()) return easingConverter.easingFromString(names[i]);\n    return null;\n}\n\nfunction easingName(easing)\n{\n    const names = easingNames();\n    for (let i = 0; i < names.length; i++)\n        if (easingConverter.easingFromString(names[i]) === easing) return names[i];\n    return String(easing);\n}\n\nfunction portAnimState(port)\n{\n    return { \"animated\": port.isAnimated(), \"anim\": port.anim ? port.anim.getSerialized() : null };\n}\n\nfunction applyPortAnimState(opId, portName, state)\n{\n    const o = CABLES.patch.getOpById(opId);\n    if (!o) return;\n    const p = o.getPort(portName);\n    if (!p) return;\n\n    p.setAnimated(state.animated);\n    if (state.animated && state.anim)\n    {\n        p.anim.deserialize(state.anim, true);\n        p.anim.loop = state.anim.loop || CABLES.Anim.LOOP_OFF;\n        p.anim.emitEvent(CABLES.Anim.EVENT_CHANGE, p.anim);\n    }\n    o.patch.emitEvent(CABLES.Port.EVENT_ANIM_UPDATED, o, p, p.anim);\n    gui.savedState.setUnSaved(\"mcpAnim\", o.getSubPatch());\n    if (gui.patchView.isCurrentOp(o)) o.refreshParams();\n}\n\n// runs change(port) and registers one undo step that restores the animation state of the port from before\nfunction changePortAnimUndoable(opId, portName, title, change)\n{\n    const port = CABLES.patch.getOpById(opId).getPort(portName);\n    const oldState = portAnimState(port);\n\n    change(port);\n    if (port.anim) port.anim.emitEvent(CABLES.Anim.EVENT_CHANGE, port.anim);\n    applyPortAnimState(opId, portName, portAnimState(port));\n\n    const newState = portAnimState(port);\n    CABLES.UI.undo.add(\n    {\n        \"title\": title,\n        \"context\": { \"portname\": portName },\n        \"undo\": () => { applyPortAnimState(opId, portName, oldState); },\n        \"redo\": () => { applyPortAnimState(opId, portName, newState); }\n    });\n}\n\nfunction portAnimInfo(port)\n{\n    const anim = port.anim;\n    const time = CABLES.patch.timer.getTime();\n    const info = { \"animated\": port.isAnimated(), \"time\": round3(time), \"value\": port.get() };\n    if (!anim) return info;\n\n    info.loop = [\"off\", \"repeat\", \"mirror\", \"offset\"][anim.getLoop()] || anim.getLoop();\n    info.length = anim.keys.length ? round3(anim.lastKey.time) : 0;\n    info.valueAtTime = anim.keys.length ? anim.getValue(time) : null;\n    info.keys = [];\n    for (let i = 0; i < anim.keys.length; i++)\n        info.keys.push({ \"time\": round3(anim.keys[i].time), \"value\": anim.keys[i].value, \"easing\": easingName(anim.keys[i].getEasing()) });\n    return info;\n}\n\nfunction round3(v)\n{\n    return Math.round(v * 1000) / 1000;\n}\n\n// registers the tools of this file, called by buildMcpServer\nfunction registerAnimTools(server)\n{\n    server.tool(\n        \"timeline\",\n        \"control the timeline: play (true plays, false pauses) and time (jump to a time in seconds). viewStart/viewLength scroll/zoom the timeline panel so it shows viewLength seconds starting at viewStart (animated, the reported view is from before the change). without arguments it only reports the current time, whether it is playing and, if the timeline panel is open, its view. animated ports and Ops.TimeLine.* ops follow this time.\", { \"play\": z.boolean().optional(), \"time\": z.number().optional(), \"viewStart\": z.number().optional(), \"viewLength\": z.number().optional() },\n        ({ play, time, viewStart, viewLength }) =>\n        {\n            const timer = CABLES.patch.timer;\n            logMcp(\"timeline\" + (play !== undefined ? (play ? \" play\" : \" pause\") : \"\") + (time !== undefined ? \" time \" + time : \"\"));\n\n            if (time !== undefined) timer.setTime(time);\n            if (play === true) timer.play();\n            if (play === false) timer.pause();\n\n            const result = { \"time\": round3(timer.getTime()), \"playing\": timer.isPlaying() };\n            const glTimeline = gui.glTimeline;\n            if (glTimeline)\n            {\n                result.view = { \"start\": round3(glTimeline.view.timeLeft), \"length\": round3(glTimeline.view.visibleTime), \"saved\": glTimeline.savePatchData().view };\n                if (viewLength !== undefined) glTimeline.view.setZoomLength(viewLength);\n                if (viewStart !== undefined) glTimeline.view.scrollTo(viewStart);\n            }\n            else if (viewStart !== undefined || viewLength !== undefined) return respondError(\"timeline is not open, run the command \\\"Show timeline\\\" first\");\n\n            return respondText(JSON.stringify(result));\n        }\n    );\n\n    server.tool(\n        \"set-port-animated\",\n        \"make a number input port animated (keyframed by the timeline) or not animated anymore. a newly animated port gets a first keyframe with its current value at the current timeline time. undoable. the same way Ops.TimeLine.Anim has an animated \\\"Value\\\" port whose anim can be reused by linking its \\\"Anim\\\" output to several Ops.TimeLine.AnimGetValue ops.\", { \"opId\": z.string(), \"portName\": z.string(), \"animated\": z.boolean() },\n        ({ opId, portName, animated }) =>\n        {\n            logMcp((animated ? \"animate \" : \"unanimate \") + opLabel(opId) + \".\" + portName);\n\n            const found = getAnimatablePort(opId, portName);\n            if (found.error) return respondError(found.error);\n\n            if (found.port.isAnimated() != animated)\n                changePortAnimUndoable(opId, portName, (animated ? \"Animate \" : \"Unanimate \") + portName, (port) => { port.setAnimated(animated); });\n\n            return respondText(JSON.stringify(portAnimInfo(found.port)));\n        }\n    );\n\n    server.tool(\n        \"get-anim\",\n        \"get the animation of a port: whether it is animated, its keyframes (time in seconds, value, easing), loop mode, length (time of the last keyframe), the current timeline time and the value at that time.\", { \"opId\": z.string(), \"portName\": z.string() },\n        ({ opId, portName }) =>\n        {\n            logMcp(\"get anim \" + opLabel(opId) + \".\" + portName);\n\n            const found = getAnimatablePort(opId, portName);\n            if (found.error) return respondError(found.error);\n\n            return respondText(JSON.stringify(portAnimInfo(found.port)));\n        }\n    );\n\n    server.tool(\n        \"set-keyframes\",\n        \"add or change keyframes of a number input port, the port is made animated if it is not yet. keys is a list of { time (seconds), value, easing (optional) }, a key at an existing time replaces it. easing is the curve from this key to the next one, one of: \" + easingNames().join(\", \") + \" (default linear). clear=true removes all existing keys first. loop sets the loop mode after the last key: off, repeat, mirror or offset. undoable as one step.\",\n        {\n            \"opId\": z.string(),\n            \"portName\": z.string(),\n            \"keys\": z.array(z.object({ \"time\": z.number(), \"value\": z.number(), \"easing\": z.string().optional() })),\n            \"clear\": z.boolean().optional(),\n            \"loop\": z.enum([\"off\", \"repeat\", \"mirror\", \"offset\"]).optional()\n        },\n        ({ opId, portName, keys, clear, loop }) =>\n        {\n            logMcp(\"set \" + keys.length + \" keyframes \" + opLabel(opId) + \".\" + portName);\n\n            const found = getAnimatablePort(opId, portName);\n            if (found.error) return respondError(found.error);\n            if (clear && keys.length == 0) return respondError(\"clear needs at least one key, use set-port-animated to remove the animation\");\n\n            for (let i = 0; i < keys.length; i++)\n                if (keys[i].easing !== undefined && easingByName(keys[i].easing) === null) return respondError(\"unknown easing \\\"\" + keys[i].easing + \"\\\", use one of: \" + easingNames().join(\", \"));\n\n            changePortAnimUndoable(opId, portName, \"Keyframes \" + portName, (port) =>\n            {\n                if (!port.isAnimated()) port.setAnimated(true);\n                if (clear) port.anim.clear();\n\n                for (let i = 0; i < keys.length; i++)\n                {\n                    const key = port.anim.setValue(keys[i].time, keys[i].value);\n                    if (keys[i].easing !== undefined) key.setEasing(easingByName(keys[i].easing));\n                }\n                port.anim.sortKeys();\n\n                if (loop !== undefined) port.anim.setLoop([\"off\", \"repeat\", \"mirror\", \"offset\"].indexOf(loop));\n            });\n\n            return respondText(JSON.stringify(portAnimInfo(found.port)));\n        }\n    );\n\n    server.tool(\n        \"delete-keyframes\",\n        \"delete keyframes of an animated port by their times in seconds (see get-anim). an animation needs at least one key, to remove the whole animation use set-port-animated with animated=false. undoable as one step.\", { \"opId\": z.string(), \"portName\": z.string(), \"times\": z.array(z.number()) },\n        ({ opId, portName, times }) =>\n        {\n            logMcp(\"delete \" + times.length + \" keyframes \" + opLabel(opId) + \".\" + portName);\n\n            const found = getAnimatablePort(opId, portName);\n            if (found.error) return respondError(found.error);\n            if (!found.port.isAnimated()) return respondError(\"port \\\"\" + portName + \"\\\" on op \" + opId + \" is not animated\");\n\n            const anim = found.port.anim;\n            const toDelete = [];\n            const notFound = [];\n            for (let i = 0; i < times.length; i++)\n            {\n                const key = anim.keys.find((k) => Math.abs(k.time - times[i]) < KEYFRAME_TIME_TOLERANCE);\n                if (key) toDelete.push(key);\n                else notFound.push(times[i]);\n            }\n\n            if (notFound.length) return respondError(\"no keyframe at time \" + notFound.join(\", \") + \", nothing deleted\");\n            if (toDelete.length >= anim.keys.length) return respondError(\"that would delete all keyframes, use set-port-animated with animated=false to remove the animation\");\n\n            changePortAnimUndoable(opId, portName, \"Delete keyframes \" + portName, (port) =>\n            {\n                for (let i = 0; i < toDelete.length; i++) port.anim.remove(toDelete[i]);\n            });\n\n            return respondText(JSON.stringify(portAnimInfo(found.port)));\n        }\n    );\n}\n","inc_console_js":"// the editor's console via the devtools protocol (needs electron started with --remote-debugging-port)\n\nconst DEVTOOLS_PORT = 9222;\nconst CONSOLE_MAX_ENTRIES = 1000;\nconst CONSOLE_API_LEVELS = { \"debug\": \"verbose\", \"trace\": \"verbose\", \"warning\": \"warning\", \"error\": \"error\", \"assert\": \"error\" };\nlet devToolsConnecting = null;\n\n// console capture through the chrome devtools protocol, the only way to also get browser messages like\n// webgl warnings, which never pass through console.*. needs electron started with --remote-debugging-port\nfunction getJson(url)\n{\n    return new Promise((resolve, reject) =>\n    {\n        http.get(url, (res) =>\n        {\n            let body = \"\";\n            res.on(\"data\", (chunk) => { body += chunk; });\n            res.on(\"end\", () =>\n            {\n                try { resolve(JSON.parse(body)); }\n                catch (e) { reject(e); }\n            });\n        }).on(\"error\", reject);\n    });\n}\n\nfunction addConsoleEntry(level, source, text, timestamp, url, line)\n{\n    const entry = { \"timestamp\": timestamp || Date.now(), \"level\": level, \"source\": source, \"text\": text };\n    if (url) entry.location = url.split(\"/\").pop() + (line !== undefined ? \":\" + line : \"\");\n\n    consoleEntries.push(entry);\n    if (consoleEntries.length > CONSOLE_MAX_ENTRIES) consoleEntries.shift();\n}\n\nfunction remoteObjectToString(obj)\n{\n    if (obj.value !== undefined) return typeof obj.value == \"string\" ? obj.value : JSON.stringify(obj.value);\n    return obj.description || obj.type;\n}\n\n// console args as one line, %c styling placeholders and their css arguments are dropped\nfunction consoleArgsToString(args)\n{\n    const strs = args.map(remoteObjectToString);\n    if (strs.length && typeof args[0].value == \"string\" && args[0].value.includes(\"%c\"))\n    {\n        const numStyles = args[0].value.split(\"%c\").length - 1;\n        strs.splice(1, numStyles);\n        strs[0] = strs[0].replace(/%c/g, \"\");\n    }\n    return strs.join(\" \");\n}\n\nfunction onDevToolsMessage(data)\n{\n    const msg = JSON.parse(String(data));\n    const params = msg.params;\n\n    if (msg.method == \"Log.entryAdded\")\n    {\n        const e = params.entry;\n        addConsoleEntry(e.level, e.source, e.text, e.timestamp, e.url, e.lineNumber);\n    }\n    else if (msg.method == \"Runtime.consoleAPICalled\")\n    {\n        const frame = params.stackTrace && params.stackTrace.callFrames[0];\n        addConsoleEntry(CONSOLE_API_LEVELS[params.type] || \"info\", \"console\", consoleArgsToString(params.args), params.timestamp, frame && frame.url, frame && frame.lineNumber + 1);\n    }\n    else if (msg.method == \"Runtime.exceptionThrown\")\n    {\n        const d = params.exceptionDetails;\n        addConsoleEntry(\"error\", \"exception\", d.exception ? d.exception.description : d.text, params.timestamp, d.url, d.lineNumber + 1);\n    }\n}\n\nasync function openDevToolsSocket()\n{\n    let targets;\n    try\n    {\n        targets = await getJson(\"http://127.0.0.1:\" + DEVTOOLS_PORT + \"/json\");\n    }\n    catch (e)\n    {\n        throw new Error(\"devtools port \" + DEVTOOLS_PORT + \" not reachable (\" + e.message + \"), start electron with: npm run start -- --remote-debugging-port=\" + DEVTOOLS_PORT);\n    }\n\n    // the editor runs in an iframe of the electron page, its messages arrive through the page's target\n    const pageUrl = window.top.location.href.split(\"#\")[0];\n    const target = targets.find((t) => t.type == \"page\" && t.url.split(\"#\")[0] == pageUrl);\n    if (!target) throw new Error(\"no devtools target found for \" + pageUrl + \", targets: \" + targets.map((t) => t.type + \" \" + t.url).join(\", \"));\n\n    const WebSocket = op.require(\"ws\");\n    const socket = new WebSocket(target.webSocketDebuggerUrl);\n    await new Promise((resolve, reject) =>\n    {\n        socket.once(\"open\", resolve);\n        socket.once(\"error\", reject);\n    });\n\n    socket.on(\"message\", onDevToolsMessage);\n    socket.on(\"close\", () => { if (devToolsSocket === socket) devToolsSocket = null; });\n\n    // enabling replays the messages logged so far, so start with an empty list\n    consoleEntries.length = 0;\n    let msgId = 0;\n    for (const method of [\"Log.enable\", \"Runtime.enable\"]) socket.send(JSON.stringify({ \"id\": ++msgId, \"method\": method }));\n\n    devToolsSocket = socket;\n}\n\nfunction connectDevTools()\n{\n    if (devToolsSocket) return Promise.resolve();\n    if (!devToolsConnecting) devToolsConnecting = openDevToolsSocket().finally(() => { devToolsConnecting = null; });\n    return devToolsConnecting;\n}\n\n// registers the tools of this file, called by buildMcpServer\nfunction registerConsoleTools(server)\n{\n    server.tool(\n        \"get-console-logs\",\n        \"read the editor's console: console.log/warn/error, uncaught exceptions and browser messages like the yellow webgl warnings (GL_INVALID_OPERATION...). needs electron started with --remote-debugging-port=9222. minLevel: verbose, info, warning or error (default info). optional str filters by text, limit is the number of newest entries (default 100), clear empties the list afterwards.\", { \"minLevel\": z.enum(CONSOLE_LEVELS).optional(), \"str\": z.string().optional(), \"limit\": z.number().optional(), \"clear\": z.boolean().optional() },\n        async ({ minLevel, str, limit, clear }) =>\n        {\n            logMcp(\"get console logs\" + (str ? \" \\\"\" + str + \"\\\"\" : \"\"));\n\n            try\n            {\n                await connectDevTools();\n            }\n            catch (e)\n            {\n                return respondError(\"could not connect to devtools: \" + e.message);\n            }\n\n            const minIndex = CONSOLE_LEVELS.indexOf(minLevel || \"info\");\n            const filter = (str || \"\").toLowerCase();\n            const lines = consoleEntries\n                .filter((e) => CONSOLE_LEVELS.indexOf(e.level) >= minIndex)\n                .filter((e) => !filter || e.text.toLowerCase().includes(filter))\n                .sort((a, b) => a.timestamp - b.timestamp)\n                .slice(-(limit || CONSOLE_DEFAULT_LIMIT))\n                .map((e) => new Date(e.timestamp).toLocaleTimeString() + \" \" + e.level + \" [\" + e.source + \"] \" + e.text + (e.location ? \" (\" + e.location + \")\" : \"\"));\n\n            if (clear) consoleEntries.length = 0;\n\n            return respondText(lines.length ? lines.join(\"\\n\") : \"no console entries\" + (filter || minLevel ? \" matching the filter\" : \"\"));\n        }\n    );\n}\n","inc_opfiles_js":"// reading and writing op code and attachments\n\nfunction getOpSource(opname)\n{\n    return new Promise((resolve, reject) =>\n    {\n        const opDoc = gui.opDocs.getOpDocByName(opname);\n        if (!opDoc)\n        {\n            reject(new Error(\"no op found with name \" + opname));\n            return;\n        }\n\n        CABLESUILOADER.talkerAPI.send(\"getOpCode\", { \"opname\": opDoc.id, \"projectId\": gui.patchId }, (err, rslt) =>\n        {\n            if (err) reject(new Error(err));\n            else resolve(rslt.code);\n        });\n    });\n}\n\n// attachment file names always start with att_, e.g. att_inc_node.js\nfunction attachmentFileName(name)\n{\n    return name.startsWith(\"att_\") ? name : \"att_\" + name;\n}\n\nfunction getOpDocOrThrow(opname)\n{\n    const opDoc = gui.opDocs.getOpDocByName(opname);\n    if (!opDoc) throw new Error(\"no op found with name \" + opname);\n    return opDoc;\n}\n\nasync function readOpAttachment(opname, name)\n{\n    const opDoc = getOpDocOrThrow(opname);\n    const res = await talkerSend(\"opAttachmentGet\", { \"opname\": opDoc.id, \"name\": attachmentFileName(name) });\n    if (!res || res.content === undefined || res.content === null) throw new Error(\"no attachment \" + attachmentFileName(name) + \" in op \" + opname + \", see list-op-attachments\");\n    return res.content;\n}\n\n// writes an attachment, creates it first if the op does not have it yet\nasync function writeOpAttachment(opname, name, content)\n{\n    const opDoc = getOpDocOrThrow(opname);\n    const fileName = attachmentFileName(name);\n    opDoc.attachmentFiles = opDoc.attachmentFiles || [];\n\n    let created = false;\n    if (!opDoc.attachmentFiles.includes(fileName))\n    {\n        await talkerSend(\"opAttachmentAdd\", { \"opname\": opDoc.id, \"name\": fileName.substring(4) });\n        opDoc.attachmentFiles.push(fileName);\n        created = true;\n    }\n\n    const res = await talkerSend(\"opAttachmentSave\", { \"opname\": opDoc.id, \"name\": fileName, \"content\": content });\n    if (res && res.data && res.data.updated) gui.patchView.store.setServerDate(res.data.updated);\n    gui.emitEvent(\"refreshManageOp\", opDoc.name);\n    logMcp(\"saved \" + opname + \"/\" + fileName);\n    return created;\n}\n\n// ops created via mcp always live in the local namespace\nconst CREATE_OP_NAMESPACE = \"Ops.Local.\";\n\n// creates a new op (the location follows from its name), optionally with code and attachments { \"att_name\": content }, and loads it.\n// attachments are written afterwards, passing them to opCreate fails in electron when the project has op dirs\nasync function createOp(opname, code, attachments)\n{\n    if (!opname.startsWith(CREATE_OP_NAMESPACE) || opname.length <= CREATE_OP_NAMESPACE.length) throw new Error(\"op name has to start with \" + CREATE_OP_NAMESPACE + \", e.g. \" + CREATE_OP_NAMESPACE + \"MyOp\");\n\n    const req = { \"opname\": opname };\n    if (code) req.code = code;\n\n    const res = await withTimeout(talkerSend(\"opCreate\", req), 10000, \"opCreate\");\n    if (res && res.problems && res.problems.length) throw new Error(res.problems.join(\", \"));\n\n    const created = (res && res.data) || res;\n    await withTimeout(new Promise((resolve) => { gui.serverOps.loadOp(created, () => { resolve(); }); }), 15000, \"loadOp\");\n\n    for (const name in attachments || {}) await withTimeout(writeOpAttachment(opname, name, attachments[name]), 10000, \"attachment \" + name);\n    if (attachments && Object.keys(attachments).length) await executeOp(opname);\n\n    gui.opSelect().reload();\n    return created;\n}\n\n// saves new op code like the op code editor does, also updates the op's editor tab if it is open\n// so saving that tab later does not bring back the old code\nasync function saveOpCode(opname, code)\n{\n    const opDoc = getOpDocOrThrow(opname);\n    const res = await talkerSend(\"saveOpCode\", { \"opname\": opDoc.id, \"code\": code, \"format\": false });\n    if (!res.success) throw new Error(res.error ? JSON.stringify(res.error) : \"saving failed\");\n    if (res.updated) gui.patchView.store.setServerDate(res.updated);\n\n    const tab = findOpenTab(urlName(opname));\n    if (tab) tab.editor.setContent(code);\n    logMcp(\"saved \" + opname);\n}\n\n// the op code, or the content of one of its attachments when attachment is given\nfunction readOpText(opname, attachment)\n{\n    return attachment ? readOpAttachment(opname, attachment) : getOpSource(opname);\n}\n\n// executes the op afterwards; the response of an edit to this op itself has to be sent before\n// it restarts the mcp server, so that execution is delayed\nasync function writeOpText(opname, attachment, text)\n{\n    if (attachment) await writeOpAttachment(opname, attachment, text);\n    else await saveOpCode(opname, text);\n\n    if (opname === op.objName) setTimeout(() => { executeOp(opname); }, SELF_EXECUTE_DELAY_MS);\n    else await executeOp(opname);\n}\n\nfunction countOccurrences(text, part)\n{\n    return text.split(part).length - 1;\n}\n\n// lines with their line numbers, like cat -n\nfunction numberedLines(lines, firstLine)\n{\n    return lines.map((line, i) => { return (firstLine + i) + \"\\t\" + line; }).join(\"\\n\");\n}\n\n// reloads the code of an op in all its instances in the patch\nfunction executeOp(opname)\n{\n    return new Promise((resolve) =>\n    {\n        const timeout = setTimeout(resolve, 15000);\n        gui.serverOps.execute(opname, () =>\n        {\n            clearTimeout(timeout);\n            resolve();\n        });\n    });\n}\n\n// the documentation of an op as a plain object, null if there is none\nfunction getOpDocData(objName)\n{\n    const opDoc = gui.opDocs.getOpDocByName(objName);\n    if (!opDoc) return null;\n\n    return {\n        \"name\": opDoc.name,\n        \"id\": opDoc.id,\n        \"summary\": opDoc.summary,\n        \"content\": opDoc.content,\n        \"description\": opDoc.description,\n        \"version\": opDoc.version,\n        \"oldVersion\": opDoc.oldVersion,\n        \"hidden\": opDoc.hidden,\n        \"authorName\": opDoc.authorName,\n        \"exampleProjectId\": opDoc.exampleProjectId,\n        \"libs\": opDoc.libs,\n        \"coreLibs\": opDoc.coreLibs,\n        \"dependencies\": opDoc.dependencies,\n        \"ports\": opDoc.docs ? opDoc.docs.ports : undefined,\n        \"layout\": opDoc.layout\n    };\n}\n\n// resolves any uri this server hands out (mcpfile:///, cables://op/, cables://opdoc/ or cables://patch.json) to { mimeType, text }\nasync function readResourceContent(uri)\n{\n    if (uri.startsWith(\"mcpfile:///\"))\n    {\n        const tab = findOpenTab(uri.replace(\"mcpfile:///\", \"\"));\n        if (!tab) throw new Error(\"no opened file matches uri \" + uri);\n        return { \"mimeType\": \"text/plain\", \"text\": tab.editor.getContent() };\n    }\n    if (uri.startsWith(\"cables://op/\"))\n    {\n        const code = await getOpSource(uri.replace(\"cables://op/\", \"\"));\n        return { \"mimeType\": \"application/javascript\", \"text\": code };\n    }\n    if (uri.startsWith(\"cables://opdoc/\"))\n    {\n        const objName = uri.replace(\"cables://opdoc/\", \"\");\n        const doc = getOpDocData(objName);\n        if (!doc) throw new Error(\"no op docs found for \" + objName);\n        return { \"mimeType\": \"application/json\", \"text\": JSON.stringify(doc, null, 1) };\n    }\n    if (uri === \"cables://patch.json\") return { \"mimeType\": \"application/json\", \"text\": JSON.stringify(op.patch.serialize()) };\n    throw new Error(\"unsupported uri \" + uri);\n}\n\n// the include attachments of an op (att_inc_*.js), in the order they are put in front of its code\nfunction includeFileNames(opname)\n{\n    const files = getOpDocOrThrow(opname).attachmentFiles || [];\n    const names = [];\n    for (let i = 0; i < files.length; i++)\n        if (files[i].startsWith(\"att_inc_\")) names.push(files[i]);\n    return names.sort();\n}\n\n// the lines that contain text, as \"<prefix><line number>\\t<line>\"\nfunction findLines(lines, text, prefix)\n{\n    const found = [];\n    for (let i = 0; i < lines.length; i++)\n        if (lines[i].includes(text)) found.push(prefix + (i + 1) + \"\\t\" + lines[i]);\n    return found;\n}\n\n// registers the tools of this file, called by buildMcpServer\nfunction registerOpFileTools(server)\n{\n    server.tool(\n        \"read-op\",\n        \"read the code of an op (or one of its attachments, att_ prefix optional) with line numbers, much cheaper than reading the whole file: fromLine/toLine limit it to a range of lines, find only lists the lines containing that text, without attachment it also searches the op's include attachments (att_inc_*.js) and prefixes each line with its file name. use edit-op-text to change it.\",\n        { \"opname\": z.string(), \"attachment\": z.string().optional(), \"fromLine\": z.number().optional(), \"toLine\": z.number().optional(), \"find\": z.string().optional() },\n        async ({ opname, attachment, fromLine, toLine, find }) =>\n        {\n            logMcp(\"read op \" + opname + (attachment ? \"/\" + attachmentFileName(attachment) : \"\"));\n\n            try\n            {\n                const lines = (await readOpText(opname, attachment)).split(\"\\n\");\n\n                if (find)\n                {\n                    const includes = attachment ? [] : includeFileNames(opname);\n                    let found = findLines(lines, find, includes.length ? opname + \".js:\" : \"\");\n                    for (let i = 0; i < includes.length; i++)\n                        found = found.concat(findLines((await readOpAttachment(opname, includes[i])).split(\"\\n\"), find, includes[i] + \":\"));\n\n                    return respondText(found.length ? found.join(\"\\n\") : \"\\\"\" + find + \"\\\" not found\");\n                }\n\n                const first = Math.max(1, fromLine || 1);\n                const last = Math.min(lines.length, toLine || lines.length);\n                return respondText(lines.length + \" lines\\n\" + numberedLines(lines.slice(first - 1, last), first));\n            }\n            catch (e)\n            {\n                return respondError(\"could not read op: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"edit-op-text\",\n        \"change the code of an op (or one of its attachments, att_ prefix optional) by replacing oldText with newText, without sending the whole file. oldText has to match exactly once (copy it from read-op without the line numbers, include enough surrounding lines to make it unique), or pass replaceAll=true to replace every occurrence. the op is saved and re-executed afterwards.\",\n        { \"opname\": z.string(), \"attachment\": z.string().optional(), \"oldText\": z.string(), \"newText\": z.string(), \"replaceAll\": z.boolean().optional() },\n        async ({ opname, attachment, oldText, newText, replaceAll }) =>\n        {\n            logMcp(\"edit op \" + opname + (attachment ? \"/\" + attachmentFileName(attachment) : \"\"));\n\n            try\n            {\n                const text = await readOpText(opname, attachment);\n                const count = countOccurrences(text, oldText);\n\n                if (!oldText || count == 0) return respondError(\"oldText not found, nothing changed\");\n                if (count > 1 && !replaceAll) return respondError(\"oldText found \" + count + \" times, add surrounding lines to make it unique or pass replaceAll=true; nothing changed\");\n\n                await writeOpText(opname, attachment, text.split(oldText).join(newText));\n                return respondText(\"replaced \" + count + \" occurrence\" + (count > 1 ? \"s\" : \"\") + \", op saved and executed\");\n            }\n            catch (e)\n            {\n                return respondError(\"could not edit op: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"edit-op\",\n        \"open an op to edit and change it\",\n        { \"opname\": z.string() },\n        (opts) =>\n        {\n            logMcp(\"edit op \" + opts.opname);\n            gui.serverOps.edit(opts.opname, false, null, true);\n            return respond({ \"content\": [] });\n        }\n    );\n\n    server.tool(\n        \"write-opened-resources\",\n        \"change/write content of an opened file\",\n        { \"uri\": z.string(), \"text\": z.string() },\n        ({ uri, text }) =>\n        {\n            logMcp(\"write file \" + uriLabel(uri));\n            const tab = findOpenTab(uri.replace(\"mcpfile:///\", \"\"));\n            if (tab)\n            {\n                tab.editor.setContent(text);\n                tab.editor.save();\n                logMcp(\"saved \" + uriLabel(uri));\n            }\n\n            return respondText(tab ? \"content updated\" : \"no opened file matches uri \" + uri);\n        }\n    );\n\n    server.tool(\n        \"create-op\",\n        \"create a new op by its full name, which has to start with Ops.Local. (e.g. Ops.Local.Sdf.Sphere, other namespaces are rejected), optionally with its code and attachments as { \\\"att_name\\\": content } (att_ prefix optional). add it to the patch with add-op afterwards.\",\n        { \"opname\": z.string(), \"code\": z.string().optional(), \"attachments\": z.record(z.string()).optional() },\n        async ({ opname, code, attachments }) =>\n        {\n            logMcp(\"create op \" + opname);\n\n            if (gui.opDocs.getOpDocByName(opname)) return respondError(\"op \" + opname + \" already exists, use edit-op / write-op-attachment\");\n\n            try\n            {\n                await createOp(opname, code, attachments);\n                return respondText(\"created op \" + opname);\n            }\n            catch (e)\n            {\n                return respondError(\"could not create op: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"list-op-attachments\",\n        \"list the attachment files of an op (e.g. att_inc_node.js, att_shader.vert), by full op name. read them with read-op-attachment, change them with write-op-attachment.\",\n        { \"opname\": z.string() },\n        ({ opname }) =>\n        {\n            logMcp(\"list attachments \" + opname);\n\n            const opDoc = gui.opDocs.getOpDocByName(opname);\n            if (!opDoc) return respondError(\"no op found with name \" + opname);\n\n            const files = opDoc.attachmentFiles || [];\n            return respondText(files.length ? files.join(\"\\n\") : \"op \" + opname + \" has no attachments\");\n        }\n    );\n\n    server.tool(\n        \"read-op-attachment\",\n        \"read the content of an op attachment file by full op name and attachment name (e.g. att_inc_node.js, the att_ prefix is optional); see list-op-attachments\",\n        { \"opname\": z.string(), \"name\": z.string() },\n        async ({ opname, name }) =>\n        {\n            logMcp(\"read attachment \" + opname + \"/\" + attachmentFileName(name));\n\n            try\n            {\n                return respondText(await readOpAttachment(opname, name));\n            }\n            catch (e)\n            {\n                return respondError(\"could not read attachment: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"write-op-attachment\",\n        \"write the full content of an op attachment file (the att_ prefix is optional), creating it if the op does not have it yet. att_inc_*.js files are included into the op code, other attachments are available in the op as attachments.<name> (dots replaced by _). by default the op is re-executed afterwards so all instances in the patch use the new code; pass execute=false when writing several attachments and only execute on the last one.\",\n        { \"opname\": z.string(), \"name\": z.string(), \"content\": z.string(), \"execute\": z.boolean().optional() },\n        async ({ opname, name, content, execute }) =>\n        {\n            logMcp(\"write attachment \" + opname + \"/\" + attachmentFileName(name));\n\n            try\n            {\n                const created = await writeOpAttachment(opname, name, content);\n                if (execute !== false) await executeOp(opname);\n\n                return respondText((created ? \"created \" : \"saved \") + attachmentFileName(name) + (execute !== false ? \", op re-executed\" : \"\"));\n            }\n            catch (e)\n            {\n                return respondError(\"could not write attachment: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"delete-op-attachment\",\n        \"delete an attachment file of an op by full op name and attachment name (the att_ prefix is optional), see list-op-attachments. by default the op is re-executed afterwards so all instances in the patch use the code without it; pass execute=false when deleting several attachments and only execute on the last one.\",\n        { \"opname\": z.string(), \"name\": z.string(), \"execute\": z.boolean().optional() },\n        async ({ opname, name, execute }) =>\n        {\n            const fileName = attachmentFileName(name);\n            logMcp(\"delete attachment \" + opname + \"/\" + fileName);\n\n            try\n            {\n                const opDoc = getOpDocOrThrow(opname);\n                if (opDoc.attachmentFiles && !opDoc.attachmentFiles.includes(fileName)) return respondError(opname + \" has no attachment \" + fileName + \", see list-op-attachments\");\n\n                await withTimeout(talkerSend(\"opAttachmentDelete\", { \"opname\": opDoc.id, \"name\": fileName }), 10000, \"opAttachmentDelete\");\n                if (opDoc.attachmentFiles) opDoc.attachmentFiles.splice(opDoc.attachmentFiles.indexOf(fileName), 1);\n                gui.emitEvent(\"refreshManageOp\", opDoc.name);\n                if (execute !== false) await executeOp(opname);\n\n                return respondText(\"deleted \" + fileName + (execute !== false ? \", op re-executed\" : \"\"));\n            }\n            catch (e)\n            {\n                return respondError(\"could not delete attachment: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"read-op-dependency\",\n        \"read the content of a local dependency file of an op (e.g. ./lib.js from the op's dependencies, see get-op-docs). fromLine/toLine limit it to a range of lines, find only lists the lines containing that text.\",\n        { \"opname\": z.string(), \"name\": z.string(), \"fromLine\": z.number().optional(), \"toLine\": z.number().optional(), \"find\": z.string().optional() },\n        async ({ opname, name, fromLine, toLine, find }) =>\n        {\n            logMcp(\"read dependency \" + opname + \"/\" + name);\n\n            try\n            {\n                const lines = (await readOpDependency(opname, name)).split(\"\\n\");\n                const from = Math.max(1, fromLine || 1);\n                const to = Math.min(lines.length, toLine || lines.length);\n\n                let text = lines.length + \" lines\\n\";\n                for (let i = from; i <= to; i++)\n                {\n                    if (find && lines[i - 1].indexOf(find) == -1) continue;\n                    text += i + \"\\t\" + lines[i - 1] + \"\\n\";\n                }\n                return respondText(text);\n            }\n            catch (e)\n            {\n                return respondError(\"could not read dependency: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"write-op-dependency\",\n        \"write the full content of a local dependency file of an op (name like lib.js, stored next to the op code) and add it to the op's dependencies if it is not listed yet. type is commonjs (default, loaded as a script) or module (es module, then export names the global it is made available as). the op is re-executed afterwards; an already loaded library may need an editor reload to pick up changed code.\",\n        { \"opname\": z.string(), \"name\": z.string(), \"content\": z.string(), \"type\": z.enum([\"commonjs\", \"module\"]).optional(), \"export\": z.string().optional(), \"execute\": z.boolean().optional() },\n        async ({ opname, name, content, type, \"export\": exportName, execute }) =>\n        {\n            logMcp(\"write dependency \" + opname + \"/\" + name);\n\n            try\n            {\n                const added = await writeOpDependency(opname, name, content, type || \"commonjs\", exportName);\n                if (execute !== false) await executeOp(opname);\n\n                return respondText(\"saved \" + dependencySrc(name) + (added ? \", added to dependencies\" : \"\") + (execute !== false ? \", op re-executed\" : \"\"));\n            }\n            catch (e)\n            {\n                return respondError(\"could not write dependency: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"list-op-dependencies\",\n        \"list the dependencies of an op (src, type, export) and the dependency types this platform supports\",\n        { \"opname\": z.string() },\n        async ({ opname }) =>\n        {\n            logMcp(\"list dependencies \" + opname);\n\n            try\n            {\n                const opDoc = getOpDocOrThrow(opname);\n                return respondText(JSON.stringify({ \"dependencies\": opDoc.dependencies || [], \"supportedTypes\": CABLES.platform.getSupportedOpDependencyTypes() }, null, 1));\n            }\n            catch (e)\n            {\n                return respondError(\"could not list dependencies: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"add-op-dependency\",\n        \"add a dependency to an op, or change type/export of an existing one with the same src. src is a url (lib/commonjs/module), a local file like ./lib.js (see write-op-dependency), an npm package name like three@0.160.0 (npm), a corelib name (corelib) or an op name (op). export names the global an es module (type module) is made available as. the dependencies are loaded and the op is re-executed afterwards.\",\n        { \"opname\": z.string(), \"src\": z.string(), \"type\": z.string(), \"export\": z.string().optional(), \"execute\": z.boolean().optional() },\n        async ({ opname, src, type, \"export\": exportName, execute }) =>\n        {\n            logMcp(\"add dependency \" + opname + \" \" + src);\n\n            try\n            {\n                const opDoc = getOpDocOrThrow(opname);\n                const supportedTypes = CABLES.platform.getSupportedOpDependencyTypes();\n                if (!supportedTypes.includes(type)) return respondError(\"unsupported dependency type \" + type + \", use one of: \" + supportedTypes.join(\", \"));\n\n                const existing = findOpDependency(opDoc, src);\n                if (existing)\n                {\n                    if (existing.type == type && (existing.export || \"\") == (exportName || \"\")) return respondText(src + \" is already a \" + type + \" dependency of \" + opname);\n                    await removeOpDependency(opDoc, existing);\n                }\n\n                await addOpDependency(opDoc, src, type, exportName);\n                if (execute !== false) await executeOp(opname);\n\n                return respondText((existing ? \"changed \" : \"added \") + type + \" dependency \" + src + (execute !== false ? \", op re-executed\" : \"\"));\n            }\n            catch (e)\n            {\n                return respondError(\"could not add dependency: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"remove-op-dependency\",\n        \"remove a dependency from an op by its src (see list-op-dependencies). a local dependency file stays next to the op code. the op is re-executed afterwards.\",\n        { \"opname\": z.string(), \"src\": z.string(), \"execute\": z.boolean().optional() },\n        async ({ opname, src, execute }) =>\n        {\n            logMcp(\"remove dependency \" + opname + \" \" + src);\n\n            try\n            {\n                const opDoc = getOpDocOrThrow(opname);\n                const existing = findOpDependency(opDoc, src);\n                if (!existing) return respondError(opname + \" has no dependency \" + src + \", see list-op-dependencies\");\n\n                await removeOpDependency(opDoc, existing);\n                if (execute !== false) await executeOp(opname);\n\n                return respondText(\"removed \" + existing.type + \" dependency \" + src + (execute !== false ? \", op re-executed\" : \"\"));\n            }\n            catch (e)\n            {\n                return respondError(\"could not remove dependency: \" + e.message);\n            }\n        }\n    );\n\n}\n\nconst CHANGELOG_TYPES = [\"new op\", \"feature\", \"improvement\", \"bugfix\", \"deprecation\"];\nconst CHANGELOG_PREVIEW_LINES = 3;\nconst CHANGELOG_MAX_ENTRIES = 100000;\n\nasync function readOpChangelog(opname)\n{\n    const opDoc = getOpDocOrThrow(opname);\n    const res = await withTimeout(talkerSend(\"getOpInfo\", { \"opName\": opDoc.id, \"cl\": CHANGELOG_MAX_ENTRIES, \"sort\": \"asc\" }), 10000, \"getOpInfo\");\n    return (res && res.changelog) || [];\n}\n\nfunction findChangelogEntry(entries, date)\n{\n    for (let i = 0; i < entries.length; i++)\n        if (entries[i].date === date) return entries[i];\n    return null;\n}\n\nfunction formatChangelog(entries)\n{\n    const lines = [];\n    for (let i = 0; i < entries.length; i++)\n    {\n        const e = entries[i];\n        let line = e.date + \" \" + new Date(e.date).toISOString().substring(0, 10) + \" [\" + (e.type || \"\") + \"] \" + e.message;\n        if (e.author) line += \" (\" + e.author + \")\";\n        if (e.url) line += \" \" + e.url;\n        lines.push(line);\n    }\n    return lines.join(\"\\n\");\n}\n\nfunction findOpDependency(opDoc, src)\n{\n    const deps = opDoc.dependencies || [];\n    for (let i = 0; i < deps.length; i++)\n        if (deps[i].src === src) return deps[i];\n    return null;\n}\n\nfunction reloadOpDependencies(opDoc)\n{\n    return new Promise((resolve) =>\n    {\n        const timeout = setTimeout(resolve, 60000);\n        gui.serverOps.loadOpDependencies(opDoc.id, () =>\n        {\n            clearTimeout(timeout);\n            resolve();\n        }, true);\n    });\n}\n\nasync function addOpDependency(opDoc, src, type, exportName)\n{\n    const dep = { \"opName\": opDoc.id, \"src\": src, \"type\": type };\n    if (exportName) dep.export = exportName;\n\n    await withTimeout(new Promise((resolve, reject) =>\n    {\n        CABLESUILOADER.talkerAPI.send(\"addOpDependency\", dep, (err) =>\n        {\n            if (!err) resolve();\n            else if (err.msg === \"NPM_ERROR\" && err.data) reject(new Error(\"npm: \" + err.data.stderr));\n            else reject(new Error(err.msg || JSON.stringify(err)));\n        });\n    }), 120000, \"addOpDependency\");\n\n    opDoc.dependencies = opDoc.dependencies || [];\n    const newDep = { \"src\": src, \"type\": type };\n    if (exportName) newDep.export = exportName;\n    opDoc.dependencies.push(newDep);\n\n    await reloadOpDependencies(opDoc);\n    gui.emitEvent(\"refreshManageOp\", opDoc.name);\n}\n\nasync function removeOpDependency(opDoc, dep)\n{\n    await withTimeout(talkerSend(\"removeOpDependency\", { \"opName\": opDoc.id, \"src\": dep.src, \"type\": dep.type }), 60000, \"removeOpDependency\");\n    opDoc.dependencies.splice(opDoc.dependencies.indexOf(dep), 1);\n\n    await reloadOpDependencies(opDoc);\n    gui.emitEvent(\"refreshManageOp\", opDoc.name);\n}\n\nfunction dependencySrc(name)\n{\n    return name.startsWith(\"./\") ? name : \"./\" + name;\n}\n\nasync function readOpDependency(opname, name)\n{\n    const opDoc = getOpDocOrThrow(opname);\n    const res = await talkerSend(\"getOpDependency\", { \"opname\": opDoc.id, \"name\": dependencySrc(name) });\n    let content = res ? res.content : undefined;\n    if (content === undefined && res && res.data) content = res.data.content;\n    if (content === undefined || content === null) throw new Error(\"no dependency file \" + dependencySrc(name) + \" in op \" + opname);\n    return content;\n}\n\n// the upload talker command turns the decoded base64 string into utf8 itself, so only strings without chars above 255 survive it,\n// others are saved through the attachment path, which formats js of core ops\nasync function writeOpDependency(opname, name, content, type, exportName)\n{\n    const opDoc = getOpDocOrThrow(opname);\n    const src = dependencySrc(name);\n    const fileName = src.substring(2);\n\n    if (/^[\\u0000-ÿ]*$/.test(content))\n    {\n        await withTimeout(talkerSend(\"uploadFileToOp\", { \"opId\": opDoc.id, \"filename\": fileName, \"fileStr\": \"data:text/plain;base64,\" + btoa(content) }), 10000, \"uploadFileToOp\");\n    }\n    else\n    {\n        await withTimeout(talkerSend(\"uploadFileToOp\", { \"opId\": opDoc.id, \"filename\": fileName, \"fileStr\": \"data:text/plain;base64,\" + btoa(\" \") }), 10000, \"uploadFileToOp\");\n        await withTimeout(talkerSend(\"saveOpDependency\", { \"opname\": opDoc.id, \"name\": fileName, \"content\": content }), 10000, \"saveOpDependency\");\n    }\n\n    const deps = opDoc.dependencies || [];\n    for (let i = 0; i < deps.length; i++)\n        if (deps[i].src === src) return false;\n\n    const dep = { \"opName\": opDoc.id, \"src\": src, \"type\": type };\n    if (exportName) dep.export = exportName;\n    await withTimeout(talkerSend(\"addOpDependency\", dep), 60000, \"addOpDependency\");\n    gui.emitEvent(\"refreshManageOp\", opDoc.name);\n    return true;\n}\n","inc_patchinfo_js":"// patch errors and the compact patch overview\n\n// collects ui errors (op.uiAttribs.uierrors, set via setUiError in core_extend_op.js) of all ops,\n// plus editor diagnostics of ports (e.g. shader compile errors with line numbers).\n// level: 0 hint, 1 warning, 2 error\nfunction getPatchErrors(minLevel, opId)\n{\n    const result = [];\n    const ops = CABLES.patch.ops;\n\n    for (let i = 0; i < ops.length; i++)\n    {\n        const o = ops[i];\n        if (opId && o.id != opId) continue;\n\n        const errors = [];\n        const uiErrors = o.uiAttribs.uierrors || [];\n        for (let j = 0; j < uiErrors.length; j++)\n            if (uiErrors[j].level >= minLevel)\n                errors.push({ \"id\": uiErrors[j].id, \"level\": uiErrors[j].level, \"txt\": uiErrors[j].txt });\n\n        // diagnostics can be stale after an error was fixed, only trust them while the op still has an error\n        const diagnostics = [];\n        const ports = uiErrors.length ? o.portsIn.concat(o.portsOut) : [];\n        for (let j = 0; j < ports.length; j++)\n        {\n            const diags = ports[j].uiAttribs.editorDiagnostics;\n            if (!diags || !diags.length) continue;\n\n            // diagnostics line numbers refer to the port's value (e.g. the final generated shader code)\n            const codeLines = typeof ports[j].get() == \"string\" ? ports[j].get().split(\"\\n\") : [];\n            for (let k = 0; k < diags.length; k++)\n            {\n                const d = { \"port\": ports[j].name, \"line\": diags[k].line, \"message\": diags[k].message };\n                if (diags[k].line > 0 && codeLines[diags[k].line - 1] !== undefined) d.code = codeLines[diags[k].line - 1].trim();\n                diagnostics.push(d);\n            }\n        }\n\n        if (!errors.length && !diagnostics.length) continue;\n\n        const entry = { \"opId\": o.id, \"objName\": o.objName, \"title\": o.getTitle(), \"errors\": errors };\n        if (o.uiAttribs.subPatch && o.uiAttribs.subPatch != \"0\") entry.subPatch = o.uiAttribs.subPatch;\n        if (diagnostics.length) entry.diagnostics = diagnostics;\n        result.push(entry);\n    }\n    return result;\n}\n\nfunction linkLabel(port)\n{\n    return port.op.id + \".\" + port.name;\n}\n\nfunction isPlainValuePort(port)\n{\n    const type = port.getType();\n    return type == CABLES.Port.TYPE_VALUE || type == CABLES.Port.TYPE_STRING;\n}\n\nfunction changedPortValues(o)\n{\n    const values = [];\n    for (let i = 0; i < o.portsIn.length; i++)\n    {\n        const p = o.portsIn[i];\n        if (!isPlainValuePort(p) || p.links.length > 0 || p.get() === p.defaultValue) continue;\n        values.push(p.name + \"=\" + JSON.stringify(p.get()));\n    }\n    return values;\n}\n\nfunction patchOverviewLines(subPatch, filter, withValues)\n{\n    const lines = [];\n    const lowerFilter = (filter || \"\").toLowerCase();\n    const ops = CABLES.patch.ops;\n\n    for (let i = 0; i < ops.length; i++)\n    {\n        const o = ops[i];\n        const opSubPatch = o.uiAttribs.subPatch || \"0\";\n        if (subPatch !== undefined && opSubPatch != subPatch) continue;\n        if (lowerFilter && (o.objName + \" \" + o.getTitle()).toLowerCase().indexOf(lowerFilter) == -1) continue;\n\n        let head = o.id + \" \" + o.objName;\n        if (o.getTitle() != o.objName.split(\".\").pop()) head += \" \\\"\" + o.getTitle() + \"\\\"\";\n        if (o.uiAttribs.extendTitle) head += \" (\" + o.uiAttribs.extendTitle + \")\";\n        if (opSubPatch != \"0\") head += \" sub:\" + opSubPatch;\n        lines.push(head);\n\n        const incoming = [];\n        for (let j = 0; j < o.portsIn.length; j++)\n            for (let k = 0; k < o.portsIn[j].links.length; k++)\n                incoming.push(o.portsIn[j].name + \": \" + linkLabel(o.portsIn[j].links[k].portOut));\n\n        const outgoing = [];\n        for (let j = 0; j < o.portsOut.length; j++)\n            for (let k = 0; k < o.portsOut[j].links.length; k++)\n                outgoing.push(o.portsOut[j].name + \": \" + linkLabel(o.portsOut[j].links[k].portIn));\n\n        if (incoming.length) lines.push(\"  <- \" + incoming.join(\", \"));\n        if (outgoing.length) lines.push(\"  -> \" + outgoing.join(\", \"));\n\n        if (withValues)\n        {\n            const values = changedPortValues(o);\n            if (values.length) lines.push(\"  = \" + values.join(\", \"));\n        }\n    }\n    return lines;\n}\n\n// registers the tools of this file, called by buildMcpServer\nfunction registerPatchInfoTools(server)\n{\n    server.tool(\n        \"get-patch-overview\",\n        \"compact overview of the current patch, much smaller than cables://patch.json: one line per op with its id, full op name (objName), title and subpatch, followed by its incoming (<-) and outgoing (->) links as port: opId.port. no port values unless values=true, then only the values that differ from the op's defaults (linked ports left out). optional subPatch limits it to one subpatch, filter to ops whose name or title contains the text. use get-patch-op for all values of a single op.\", { \"subPatch\": z.string().optional(), \"filter\": z.string().optional(), \"values\": z.boolean().optional() },\n        ({ subPatch, filter, values }) =>\n        {\n            logMcp(\"patch overview\" + (filter ? \" \\\"\" + filter + \"\\\"\" : \"\"));\n\n            const lines = patchOverviewLines(subPatch, filter, values);\n            return respondText(lines.length ? lines.join(\"\\n\") : \"no ops found\");\n        }\n    );\n\n    server.tool(\n        \"get-patch-errors\",\n        \"check the current patch for errors: lists ops that show ui errors/warnings (e.g. shader compile errors, missing links, wrong input types) with their messages, plus code diagnostics (line, message, code) where available. minLevel filters by severity: 0 hint, 1 warning, 2 error (default 1). optional opId checks a single op. use it after changing shader code or port values.\", { \"minLevel\": z.number().optional(), \"opId\": z.string().optional() },\n        async ({ minLevel, opId }) =>\n        {\n            logMcp(\"check patch errors\" + (opId ? \" of \" + opLabel(opId) : \"\"));\n\n            if (opId && !CABLES.patch.getOpById(opId)) return respondError(\"no op found with id \" + opId);\n\n            // shaders recompile while rendering, so errors of the last change only show up after the next rendered frame\n            await waitForRenderedFrame();\n\n            const errors = getPatchErrors(minLevel === undefined ? 1 : minLevel, opId);\n            return respondText(errors.length ? JSON.stringify(errors, null, 1) : \"no errors found\");\n        }\n    );\n\n    server.tool(\n        \"get-patch-op\",\n        \"get one op instance from the current patch as serialized json, by its op id (see cables://patch.json for op ids): its current port values, uiAttribs, storage and outgoing links (incoming links are stored on the op they come from). this is the op as it is used in the patch, not its documentation (use get-op-docs for that) and not its source code (use cables://op/<name>).\", { \"opId\": z.string() },\n        ({ opId }) =>\n        {\n            logMcp(\"get patch op \" + opLabel(opId));\n\n            const targetOp = CABLES.patch.getOpById(opId);\n            if (!targetOp) return respondError(\"no op found with id \" + opId);\n\n            const serialized = targetOp.getSerialized();\n            if (!serialized.objName) serialized.objName = targetOp.objName;\n\n            return respondText(JSON.stringify(serialized, null, 1));\n        }\n    );\n}\n","inc_patchjson_js":"// loading patch json from the cables server (example patches), upgrading/downgrading ops, clearing the patch\n\nconst { Buffer } = op.require(\"node:buffer\");\nconst PATCH_SERVER_URL = \"https://cables.gl\";\nconst PATCH_ASSET_SERVER_URL = \"https://devsandbox.cables.gl/\";\nconst ASSETS_PATH = \"/assets/\";\nconst DOWNLOAD_MAX_REDIRECTS = 5;\nconst PASTE_TIMEOUT_MS = 60000;\nconst PASTE_GAP_X = 300;\nconst REPLACE_OP_TIMEOUT_MS = 15000;\nconst REPLACE_OP_POLL_MS = 50;\n\n// downloads a url with node (no cors restrictions) and resolves with its content as a buffer\nfunction downloadBuffer(url, redirectsLeft = DOWNLOAD_MAX_REDIRECTS)\n{\n    return new Promise((resolve, reject) =>\n    {\n        https.get(url, (res) =>\n        {\n            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0)\n            {\n                res.resume();\n                resolve(downloadBuffer(new URL(res.headers.location, url).href, redirectsLeft - 1));\n                return;\n            }\n            if (res.statusCode != 200)\n            {\n                res.resume();\n                reject(new Error(\"download failed: \" + res.statusCode + \" \" + url));\n                return;\n            }\n            const chunks = [];\n            res.on(\"data\", (chunk) => { chunks.push(chunk); });\n            res.on(\"end\", () => { resolve(Buffer.concat(chunks)); });\n            res.on(\"error\", reject);\n        }).on(\"error\", reject);\n    });\n}\n\n// accepts a patch id/short id or a patch url like https://cables.gl/p/<id> or /edit/<id>\nfunction parsePatchId(str)\n{\n    const match = str.match(/\\/(?:p|edit|view|api\\/project)\\/([^/?#]+)/);\n    if (match) return match[1];\n    return str.trim();\n}\n\n// points all file/url ports of a patch at the asset server (/assets/... and assets/... become <assetServer>/assets/...), so its files load without being downloaded first. returns the number of rewritten port values\nfunction rewritePatchAssetUrls(project, assetServer)\n{\n    const prefix = assetServer.endsWith(\"/\") ? assetServer : assetServer + \"/\";\n    let count = 0;\n\n    for (let i = 0; i < project.ops.length; i++)\n    {\n        const portsIn = project.ops[i].portsIn || [];\n        for (let j = 0; j < portsIn.length; j++)\n        {\n            const value = portsIn[j].value;\n            if (typeof value != \"string\") continue;\n\n            let path = null;\n            if (value.startsWith(ASSETS_PATH)) path = value.substring(1);\n            else if (value.startsWith(ASSETS_PATH.substring(1))) path = value;\n            if (path === null) continue;\n\n            portsIn[j].value = prefix + path;\n            count++;\n        }\n    }\n    return count;\n}\n\n// adds the ops of a serialized patch to the current subpatch the same way pasting does: loads op dependencies, gives the ops new ids, adds one undo step\nfunction pasteProject(project, x, y)\n{\n    return new Promise((resolve) =>\n    {\n        const str = JSON.stringify(project);\n        const pasteEvent = {\n            \"clipboardData\": { \"types\": [\"text/plain\"], \"getData\": () => str },\n            \"preventDefault\": () => {}\n        };\n        gui.patchView.clipboardPaste(pasteEvent, gui.patchView.getCurrentSubPatch(), x, y, (ops) => { resolve(ops || []); });\n    });\n}\n\n// the example patch id of an op, or of its newest older version that has one\nfunction findExamplePatch(opDoc)\n{\n    if (opDoc.exampleProjectId) return { \"opName\": opDoc.name, \"patchId\": opDoc.exampleProjectId };\n\n    const versions = opDoc.versions || [];\n    let index = -1;\n    for (let i = 0; i < versions.length; i++)\n        if (versions[i].name == opDoc.name) index = i;\n\n    for (let i = index - 1; i >= 0; i--)\n    {\n        const olderDoc = gui.opDocs.getOpDocByName(versions[i].name);\n        if (olderDoc && olderDoc.exampleProjectId) return { \"opName\": olderDoc.name, \"patchId\": olderDoc.exampleProjectId };\n    }\n    return null;\n}\n\n// downloads a patch json from the server and adds its ops to the current subpatch, returns the tool response\nasync function loadPatchJson(patchId, { clear, x, y, server, assetServer }, note)\n{\n    const url = (server || PATCH_SERVER_URL) + \"/api/project/\" + encodeURIComponent(patchId) + \"/patch.json\";\n\n    let patch;\n    try\n    {\n        patch = JSON.parse((await downloadBuffer(url)).toString(\"utf-8\"));\n    }\n    catch (e)\n    {\n        return respondError(\"could not load patch \" + patchId + \" from \" + url + \": \" + e.message);\n    }\n    if (!patch || !patch.ops) return respondError(\"no ops in patch \" + patchId + \" (\" + url + \")\");\n\n    const numAssetUrls = rewritePatchAssetUrls(patch, assetServer || PATCH_ASSET_SERVER_URL);\n\n    let numDeleted = 0;\n    if (clear) numDeleted = clearPatchKeepMcp();\n\n    const pos = freePastePosition();\n    const numOps = patch.ops.length;\n    const pastedOps = await withTimeout(pasteProject({ \"ops\": patch.ops }, x === undefined ? pos.x : x, y === undefined ? pos.y : y), PASTE_TIMEOUT_MS, \"paste\");\n\n    const lines = [\"loaded \\\"\" + patch.name + \"\\\" (\" + patchId + \"): added \" + pastedOps.length + \" of \" + numOps + \" ops\"];\n    if (note) lines.push(note);\n    if (pastedOps.length < numOps) lines.push((numOps - pastedOps.length) + \" ops are not available locally and were left out\");\n    if (numDeleted) lines.push(\"deleted \" + numDeleted + \" ops before\");\n    if (numAssetUrls) lines.push(\"pointed \" + numAssetUrls + \" file ports at \" + (assetServer || PATCH_ASSET_SERVER_URL));\n    return respondText(lines.join(\"\\n\"));\n}\n\n// the newest version of an outdated op, null when it is the newest\nfunction getNewestVersionName(o)\n{\n    const opDoc = gui.opDocs.getOpDocById(o.opId);\n    if (opDoc && opDoc.oldVersion && opDoc.newestVersion && opDoc.newestVersion.name) return opDoc.newestVersion.name;\n    return null;\n}\n\n// the version before an op, null when it is the first one\nfunction getPreviousVersionName(o)\n{\n    const opDoc = gui.opDocs.getOpDocByName(o.objName);\n    if (!opDoc || !opDoc.versions) return null;\n\n    let previous = null;\n    for (let i = 0; i < opDoc.versions.length; i++)\n    {\n        if (opDoc.versions[i].name == o.objName) return previous;\n        previous = opDoc.versions[i].name;\n    }\n    return null;\n}\n\n// replaces an op with another version like the upgrade/downgrade commands do: copies port values, links and position.\n// resolves with the new op and the names of linked ports the new version does not have (their links are lost)\nfunction replaceOpVersion(o, newName)\n{\n    const linkedPorts = [];\n    const ports = o.portsIn.concat(o.portsOut);\n    for (let i = 0; i < ports.length; i++)\n        if (ports[i].links.length) linkedPorts.push(ports[i].name);\n\n    const before = new Set();\n    for (let i = 0; i < CABLES.patch.ops.length; i++) before.add(CABLES.patch.ops[i].id);\n\n    const oldId = o.id;\n    gui.patchView.replaceOp(oldId, newName);\n\n    // replaceOp only calls back after switching subpatches, so wait until the old op is gone and the new one is there\n    return new Promise((resolve) =>\n    {\n        const check = () =>\n        {\n            let newOp = null;\n            for (let i = 0; i < CABLES.patch.ops.length; i++)\n                if (!before.has(CABLES.patch.ops[i].id) && CABLES.patch.ops[i].objName == newName) newOp = CABLES.patch.ops[i];\n\n            if (!newOp || CABLES.patch.getOpById(oldId))\n            {\n                setTimeout(check, REPLACE_OP_POLL_MS);\n                return;\n            }\n\n            const lostLinks = [];\n            for (let i = 0; i < linkedPorts.length; i++)\n                if (!newOp.getPort(linkedPorts[i])) lostLinks.push(linkedPorts[i]);\n\n            resolve({ \"newOp\": newOp, \"lostLinks\": lostLinks });\n        };\n        check();\n    });\n}\n\n// upgrades/downgrades ops one after another, getTargetName returns the version to replace an op with, or null to skip it\nasync function replaceOpVersions(opIds, getTargetName, skipReason, action)\n{\n    const lines = [];\n    for (let i = 0; i < opIds.length; i++)\n    {\n        const o = CABLES.patch.getOpById(opIds[i]);\n        if (!o)\n        {\n            lines.push(opIds[i] + \": no op found with this id\");\n            continue;\n        }\n\n        const targetName = getTargetName(o);\n        if (!targetName)\n        {\n            lines.push(opIds[i] + \" \" + o.objName + \": \" + skipReason);\n            continue;\n        }\n\n        logMcp(action + \" to \" + targetName);\n        try\n        {\n            const result = await withTimeout(replaceOpVersion(o, targetName), REPLACE_OP_TIMEOUT_MS, \"replace op\");\n            let line = opIds[i] + \" \" + o.objName + \" -> \" + targetName + (result.newOp ? \", new id \" + result.newOp.id : \", new op not found\");\n            if (result.lostLinks.length) line += \", lost links of ports missing in the new version: \" + result.lostLinks.join(\", \");\n            lines.push(line);\n        }\n        catch (e)\n        {\n            lines.push(opIds[i] + \" \" + o.objName + \": could not replace: \" + e.message);\n        }\n    }\n    return lines.join(\"\\n\");\n}\n\n// deletes all ops except this mcp server op and the ops linked to it\nfunction clearPatchKeepMcp()\n{\n    const keep = new Set([op.id]);\n    for (let i = 0; i < op.portsOut.length; i++)\n        for (let j = 0; j < op.portsOut[i].links.length; j++) keep.add(op.portsOut[i].links[j].getOtherPort(op.portsOut[i]).op.id);\n\n    const ids = [];\n    for (let i = 0; i < CABLES.patch.ops.length; i++)\n        if (!keep.has(CABLES.patch.ops[i].id)) ids.push(CABLES.patch.ops[i].id);\n\n    for (let i = 0; i < ids.length; i++) CABLES.patch.deleteOp(ids[i]);\n    return ids.length;\n}\n\n// patch coordinates right of all ops in the current subpatch, so pasted ops do not overlap\nfunction freePastePosition()\n{\n    const sub = gui.patchView.getCurrentSubPatch();\n    let maxX = null;\n    let minY = null;\n    for (let i = 0; i < CABLES.patch.ops.length; i++)\n    {\n        const o = CABLES.patch.ops[i];\n        if (!o.uiAttribs.translate || o.uiAttribs.subPatch != sub) continue;\n        maxX = maxX === null ? o.uiAttribs.translate.x : Math.max(maxX, o.uiAttribs.translate.x);\n        minY = minY === null ? o.uiAttribs.translate.y : Math.min(minY, o.uiAttribs.translate.y);\n    }\n    if (maxX === null) return { \"x\": 0, \"y\": 0 };\n    return { \"x\": maxX + PASTE_GAP_X, \"y\": minY };\n}\n\n// registers the tools of this file, called by buildMcpServer\nfunction registerPatchJsonTools(server)\n{\n    const loadPatchParams = { \"clear\": z.boolean().optional(), \"x\": z.number().optional(), \"y\": z.number().optional(), \"server\": z.string().optional(), \"assetServer\": z.string().optional() };\n    const loadPatchDescription = \"file ports pointing at /assets/... (project and library files) are rewritten to load from https://devsandbox.cables.gl/assets/... (assetServer changes that url). clear=true deletes all ops first, except the mcp server op and the ops linked to it. x/y place the ops, by default right of the existing ops. undoable. ops that are not available locally (e.g. user or patch ops) are left out and reported.\";\n\n    server.tool(\n        \"load-patch-json\",\n        \"download a public patch from the live cables server and add its ops to the current subpatch, like pasting them. project is the patch id, short id or url (https://cables.gl/p/<id>). \" + loadPatchDescription, { \"project\": z.string(), ...loadPatchParams },\n        async (params) =>\n        {\n            const patchId = parsePatchId(params.project);\n            logMcp(\"load patch json \" + patchId);\n            return loadPatchJson(patchId, params, \"\");\n        }\n    );\n\n    server.tool(\n        \"load-example-patch\",\n        \"load the example patch of an op by its full op name (e.g. Ops.Gl.Texture_v3) from the live cables server and add its ops to the current subpatch, like pasting them. if the op has no example patch, the example of its newest older version that has one is used. \" + loadPatchDescription, { \"opname\": z.string(), ...loadPatchParams },\n        async (params) =>\n        {\n            logMcp(\"example \" + params.opname);\n\n            const opDoc = gui.opDocs.getOpDocByName(params.opname);\n            if (!opDoc) return respondError(\"no op found with name \" + params.opname);\n\n            const example = findExamplePatch(opDoc);\n            if (!example) return respondError(params.opname + \" and its older versions have no example patch\");\n\n            let note = \"example patch of \" + example.opName;\n            if (example.opName != params.opname) note += \", \" + params.opname + \" has no example patch of its own\";\n            return loadPatchJson(example.patchId, params, note);\n        }\n    );\n\n    server.tool(\n        \"upgrade-ops\",\n        \"replace ops with the newest version of their op, the same as the editor's \\\"Upgrade selected ops\\\" command: port values, links and position are copied, the op gets a new id. opIds are op ids in the current patch, all=true upgrades every outdated op in the patch instead. ops that are already the newest version are skipped. reports links that are lost because the new version does not have that port.\", { \"opIds\": z.array(z.string()).optional(), \"all\": z.boolean().optional() },\n        async ({ opIds, all }) =>\n        {\n            let ids = opIds || [];\n            if (all)\n            {\n                ids = [];\n                for (let i = 0; i < CABLES.patch.ops.length; i++)\n                    if (getNewestVersionName(CABLES.patch.ops[i])) ids.push(CABLES.patch.ops[i].id);\n            }\n            if (!ids.length) return respondText(all ? \"no outdated ops in the patch\" : \"pass opIds or all=true\");\n\n            return respondText(await replaceOpVersions(ids, getNewestVersionName, \"already the newest version\", \"upgrade\"));\n        }\n    );\n\n    server.tool(\n        \"downgrade-ops\",\n        \"replace ops with the previous version of their op (e.g. Ops.Gl.Texture_v3 -> Ops.Gl.Texture_v2), the same as the editor's \\\"Downgrade selected op\\\" command: port values, links and position are copied, the op gets a new id. ops without a previous version are skipped. reports links that are lost because the old version does not have that port.\", { \"opIds\": z.array(z.string()) },\n        async ({ opIds }) =>\n        {\n            return respondText(await replaceOpVersions(opIds, getPreviousVersionName, \"has no previous version\", \"downgrade\"));\n        }\n    );\n\n    server.tool(\n        \"clear-patch\",\n        \"delete all ops of the patch (in all subpatches) except this mcp server op and the ops linked to it, e.g. its logger. returns the number of deleted ops.\", {},\n        () =>\n        {\n            logMcp(\"clear patch\");\n            return respondText(\"deleted \" + clearPatchKeepMcp() + \" ops\");\n        }\n    );\n}\n","inc_patchview_js":"// scrolling/zooming the patch field\n\nconst PATCHFIELD_FRAME_TIMEOUT_MS = 3000;\nconst PATCHFIELD_FIT_PADDING = 1.1;\nconst PATCHFIELD_FIT_MIN_SIZE = 250;\n\n// size of the patch field in css pixels, the unit of screen coordinates in the viewbox\nfunction patchFieldSize()\n{\n    const canvas = gui.patchView.patchRenderer.cgl.canvas;\n    return { \"w\": canvas.clientWidth, \"h\": canvas.clientHeight };\n}\n\n// the ops of the subpatch currently shown in the patch field\nfunction visiblePatchOps()\n{\n    const sub = gui.patchView.getCurrentSubPatch();\n    return CABLES.patch.ops.filter((o) => (o.uiAttribs.subPatch || 0) == sub && !o.uiAttribs.hidden);\n}\n\n// viewbox zoom is half the visible width in patch units; scroll y is stored scaled by the aspect ratio\nfunction setPatchView(x, y, zoom)\n{\n    const viewBox = gui.patchView.patchRenderer.viewBox;\n    const size = patchFieldSize();\n\n    if (zoom) viewBox.animateZoom(zoom);\n    // as user interaction, otherwise the view is shifted to the part of the field not covered by panels, and x/y would not end up in the center\n    if (x !== undefined && y !== undefined) viewBox.animateScrollTo(x, y * size.w / size.h, undefined, true);\n}\n\nfunction fitPatchView(ops)\n{\n    const bounds = gui.patchView.getOpBounds(ops);\n    const size = patchFieldSize();\n\n    const w = Math.max(bounds.size[0], PATCHFIELD_FIT_MIN_SIZE);\n    const h = Math.max(bounds.size[1], PATCHFIELD_FIT_MIN_SIZE);\n    const zoom = Math.max(w, h * size.w / size.h) / 2 * PATCHFIELD_FIT_PADDING;\n\n    setPatchView(bounds.center[0], bounds.center[1], zoom);\n}\n\n// the visible area of the patch field in patch coordinates, as used by op positions (move-op / uiAttribs.translate)\nfunction patchViewInfo()\n{\n    const glPatch = gui.patchView.patchRenderer;\n    const size = patchFieldSize();\n    const topLeft = glPatch.screenToPatchCoord(0, 0);\n    const bottomRight = glPatch.screenToPatchCoord(size.w, size.h);\n    const round = (v) => Math.round(v);\n\n    return {\n        \"zoom\": round(glPatch.viewBox.zoom),\n        \"subPatch\": gui.patchView.getCurrentSubPatch(),\n        \"visible\": { \"x1\": round(topLeft[0]), \"y1\": round(topLeft[1]), \"x2\": round(bottomRight[0]), \"y2\": round(bottomRight[1]) },\n        \"center\": { \"x\": round((topLeft[0] + bottomRight[0]) / 2), \"y\": round((topLeft[1] + bottomRight[1]) / 2) },\n        \"fieldSize\": size\n    };\n}\n\n// registers the tools of this file, called by buildMcpServer\nfunction registerPatchViewTools(server)\n{\n    server.tool(\n        \"patch-view\",\n        \"scroll/zoom the patch field (the editor's op graph, not the rendering canvas). fit=true zooms to show all ops of the current subpatch, opIds fits the view to those ops, x/y center the view on a patch coordinate (the same coordinates as op positions), zoom is half the visible width in patch units (bigger = further out). without arguments it only reports the current view. returns the visible area in patch coordinates. take a look with patch-field-screenshot.\", { \"fit\": z.boolean().optional(), \"opIds\": z.array(z.string()).optional(), \"x\": z.number().optional(), \"y\": z.number().optional(), \"zoom\": z.number().optional() },\n        async ({ fit, opIds, x, y, zoom }) =>\n        {\n            logMcp(\"patch view\");\n\n            if (opIds)\n            {\n                const ops = opIds.map((opId) => CABLES.patch.getOpById(opId));\n                const missing = opIds.filter((opId, i) => !ops[i]);\n                if (missing.length) return respondError(\"no op found with id \" + missing.join(\", \"));\n                fitPatchView(ops);\n            }\n            else if (fit)\n            {\n                const ops = visiblePatchOps();\n                if (!ops.length) return respondError(\"no ops in the current subpatch\");\n                fitPatchView(ops);\n            }\n            else if ((x === undefined) != (y === undefined)) return respondError(\"pass both x and y\");\n            else setPatchView(x, y, zoom);\n\n            // view changes are animated, report the view once they are done\n            await new Promise((resolve) => { setTimeout(resolve, PATCHFIELD_VIEW_ANIM_MS); });\n            return respondText(JSON.stringify(patchViewInfo()));\n        }\n    );\n\n    server.tool(\n        \"focus-op\",\n        \"scroll/zoom the patch editor view to center on an op and open its param panel, so the person looking at the editor can see it. does not affect rendering.\", { \"opId\": z.string() },\n        ({ opId }) =>\n        {\n            logMcp(\"focus \" + opLabel(opId));\n\n            const targetOp = CABLES.patch.getOpById(opId);\n            if (!targetOp) return respondError(\"no op found with id \" + opId);\n\n            if (!CABLES.UI || !gui.patchView || !gui.patchView.patchRenderer || !gui.patchView.patchRenderer.focusOp) return respondError(\"no patch editor UI available to focus on\");\n\n            gui.patchView.patchRenderer.focusOp(opId);\n\n            return respondText(\"focused \" + opId + \" (\" + targetOp.objName + \") in the patch editor\");\n        }\n    );\n\n    server.tool(\n        \"select-op\",\n        \"select ops in the patch editor, like clicking them. commands from run-command act on the selected ops. opIds is a list of op ids, add true keeps the current selection, otherwise it is cleared first.\", { \"opIds\": z.array(z.string()), \"add\": z.boolean().optional() },\n        ({ opIds, add }) =>\n        {\n            logMcp(\"select \" + opIds.map((opId) => { return opLabel(opId); }).join(\", \"));\n\n            if (!CABLES.UI || !gui.patchView) return respondError(\"no patch editor UI available to select in\");\n\n            const missing = opIds.filter((opId) => { return !CABLES.patch.getOpById(opId); });\n            if (missing.length > 0) return respondError(\"no op found with id \" + missing.join(\", \"));\n\n            if (!add) gui.patchView.unselectAllOps();\n            opIds.forEach((opId) => { gui.patchView.selectOpId(opId); });\n\n            const selected = gui.patchView.getSelectedOps().map((selOp) => { return selOp.id + \" (\" + selOp.objName + \")\"; });\n            return respondText(\"selected: \" + selected.join(\", \"));\n        }\n    );\n\n    server.tool(\n        \"bookmark-op\",\n        \"bookmark an op in the patch editor (like the bookmark button in its param panel) so it shows up in the bookmarks list and the command palette. bookmarked false removes the bookmark, default true. bookmarks are stored with the patch, save it afterwards.\", { \"opId\": z.string(), \"bookmarked\": z.boolean().optional() },\n        ({ opId, bookmarked }) =>\n        {\n            const wanted = bookmarked !== false;\n            logMcp((wanted ? \"bookmark \" : \"unbookmark \") + opLabel(opId));\n\n            const targetOp = CABLES.patch.getOpById(opId);\n            if (!targetOp) return respondError(\"no op found with id \" + opId);\n            if (!CABLES.UI || !gui.bookmarks) return respondError(\"no patch editor UI available for bookmarks\");\n\n            const isBookmarked = gui.bookmarks.hasBookmarkWithId(opId);\n            if (wanted && !isBookmarked) gui.bookmarks.add(opId);\n            if (!wanted && isBookmarked) gui.bookmarks.remove(opId);\n\n            const state = gui.bookmarks.hasBookmarkWithId(opId) ? \"bookmarked\" : \"not bookmarked\";\n            return respondText(opId + \" (\" + targetOp.objName + \") is \" + state);\n        }\n    );\n\n    server.tool(\n        \"move-op\",\n        \"reposition an existing op in the patch editor view (does not affect rendering, purely cosmetic layout); identify the op by its id and give its new x/y editor coordinates\", { \"opId\": z.string(), \"x\": z.number(), \"y\": z.number() },\n        ({ opId, x, y }) =>\n        {\n            logMcp(\"move \" + opLabel(opId) + \" to \" + x + \",\" + y);\n\n            const targetOp = CABLES.patch.getOpById(opId);\n            if (!targetOp) return respondError(\"no op found with id \" + opId);\n\n            const old = targetOp.uiAttribs.translate || { \"x\": 0, \"y\": 0 };\n            const oldX = old.x,\n                oldY = old.y;\n            const moveTo = (px, py) => { gui.patchView.patchRenderer.patchAPI.setOpUiAttribs(opId, \"translate\", { \"x\": px, \"y\": py }); };\n\n            moveTo(x, y);\n            CABLES.UI.undo.add(\n            {\n                \"title\": \"Move op\",\n                \"undo\": () => { moveTo(oldX, oldY); },\n                \"redo\": () => { moveTo(x, y); }\n            });\n\n            return respondText(\"moved \" + opId + \" to \" + x + \",\" + y);\n        }\n    );\n}\n","inc_screenshots_js":"// screenshots of the canvas, the patch field and the timeline\n\n// converts a png blob to base64 (without data: prefix), downscaled so its longer edge is at most maxSize\n// to keep the image (and its token cost) small; maxSize 0 = keep original size\nasync function blobToPng(blob, maxSize)\n{\n    const img = await createImageBitmap(blob);\n    const longEdge = Math.max(img.width, img.height);\n    const scale = maxSize && longEdge > maxSize ? maxSize / longEdge : 1;\n\n    const canvas = document.createElement(\"canvas\");\n    canvas.width = Math.max(1, Math.round(img.width * scale));\n    canvas.height = Math.max(1, Math.round(img.height * scale));\n    canvas.getContext(\"2d\").drawImage(img, 0, 0, canvas.width, canvas.height);\n    img.close();\n\n    return canvas.toDataURL(\"image/png\").split(\",\")[1];\n}\n\n// renders a frame and captures it right away with the renderer's own screenshot function (the same as the\n// \"save screenshot\" command), so the canvas still holds the rendered image instead of an already cleared buffer\nfunction grabScreenshot(maxSize)\n{\n    return new Promise((resolve, reject) =>\n    {\n        const cg = gui.canvasManager.currentContextCg() || CABLES.patch.cgl;\n        if (!cg || !cg.screenShot) { reject(new Error(\"no rendering context with a screenshot function found\")); return; }\n\n        cg.patch.renderOneFrame();\n        cg.screenShot((blob) =>\n        {\n            if (!blob) { reject(new Error(\"screenshot returned no image\")); return; }\n            blobToPng(blob, maxSize).then(resolve, reject);\n        }, false, \"image/png\");\n    });\n}\n\n// captures the patch field (the glpatch canvas) right after its next rendered frame, while the drawing buffer still holds the image\nfunction grabPatchFieldScreenshot(maxSize)\n{\n    return new Promise((resolve, reject) =>\n    {\n        const cgl = gui.patchView.patchRenderer.cgl;\n        const timeout = setTimeout(() =>\n        {\n            cgl.off(listener);\n            reject(new Error(\"patch field did not render a frame\"));\n        }, PATCHFIELD_FRAME_TIMEOUT_MS);\n\n        const listener = cgl.on(\"endFrame\", () =>\n        {\n            clearTimeout(timeout);\n            setTimeout(() => { cgl.off(listener); }, 0);\n            cgl.screenShot((blob) =>\n            {\n                if (!blob) { reject(new Error(\"screenshot returned no image\")); return; }\n                blobToPng(blob, maxSize).then(resolve, reject);\n            }, false, \"image/png\");\n        });\n    });\n}\n\n// captures the timeline canvas right after a frame it renders; only the gl part, the html line titles on top are not in the image\nfunction grabTimelineScreenshot(maxSize)\n{\n    return new Promise((resolve, reject) =>\n    {\n        const glTimeline = gui.glTimeline;\n        if (!glTimeline) { reject(new Error(\"timeline is not open, run the command \\\"Show timeline\\\" first\")); return; }\n\n        const cgl = glTimeline.cgl;\n        const timeout = setTimeout(() =>\n        {\n            cgl.off(listener);\n            reject(new Error(\"timeline did not render a frame\"));\n        }, PATCHFIELD_FRAME_TIMEOUT_MS);\n\n        const listener = cgl.on(\"endFrame\", () =>\n        {\n            clearTimeout(timeout);\n            setTimeout(() => { cgl.off(listener); }, 0);\n            cgl.screenShot((blob) =>\n            {\n                if (!blob) { reject(new Error(\"screenshot returned no image\")); return; }\n                blobToPng(blob, maxSize).then(resolve, reject);\n            }, false, \"image/png\");\n        });\n\n        glTimeline.needsUpdateAll = \"mcp screenshot\";\n    });\n}\n\n// registers the tools of this file, called by buildMcpServer\nfunction registerScreenshotTools(server)\n{\n    server.tool(\n        \"screenshot\",\n        \"take a screenshot of the patch's rendering canvas and return it as a png image; use it to check what a change looks like. maxSize limits the longer edge in pixels (default \" + SCREENSHOT_DEFAULT_MAX_SIZE + \", 0 = original size); larger images cost more tokens.\", { \"maxSize\": z.number().optional() },\n        async ({ maxSize }) =>\n        {\n            logMcp(\"screenshot\");\n\n            try\n            {\n                const png = await grabScreenshot(maxSize ?? SCREENSHOT_DEFAULT_MAX_SIZE);\n                return respond({ \"content\": [{ \"type\": \"image\", \"data\": png, \"mimeType\": \"image/png\" }] });\n            }\n            catch (e)\n            {\n                return respondError(\"screenshot failed: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"patch-field-screenshot\",\n        \"take a screenshot of the patch field (the editor's op graph with ops and links, not the rendering canvas) as a png image. maxSize limits the longer edge in pixels (default \" + SCREENSHOT_DEFAULT_MAX_SIZE + \", 0 = original size). use patch-view to scroll/zoom first; panels on top of the patch field are not in the image.\", { \"maxSize\": z.number().optional() },\n        async ({ maxSize }) =>\n        {\n            logMcp(\"patch field screenshot\");\n\n            try\n            {\n                const png = await grabPatchFieldScreenshot(maxSize ?? SCREENSHOT_DEFAULT_MAX_SIZE);\n                return respond({ \"content\": [{ \"type\": \"image\", \"data\": png, \"mimeType\": \"image/png\" }] });\n            }\n            catch (e)\n            {\n                return respondError(\"patch field screenshot failed: \" + e.message);\n            }\n        }\n    );\n\n    server.tool(\n        \"timeline-screenshot\",\n        \"take a screenshot of the timeline panel (ruler, overview, keys and curves) as a png image. only the gl canvas: the html line titles and buttons are not in the image. maxSize limits the longer edge in pixels (default \" + SCREENSHOT_DEFAULT_MAX_SIZE + \", 0 = original size). the timeline has to be open (command \\\"Show timeline\\\").\", { \"maxSize\": z.number().optional() },\n        async ({ maxSize }) =>\n        {\n            logMcp(\"timeline screenshot\");\n\n            try\n            {\n                const png = await grabTimelineScreenshot(maxSize ?? SCREENSHOT_DEFAULT_MAX_SIZE);\n                return respond({ \"content\": [{ \"type\": \"image\", \"data\": png, \"mimeType\": \"image/png\" }] });\n            }\n            catch (e)\n            {\n                return respondError(\"timeline screenshot failed: \" + e.message);\n            }\n        }\n    );\n}\n","inc_tidyup_js":"// tidy-up-ops: layout of ops in rows following their links\n\nconst CLEANUP_GRID_X = 12;\nconst CLEANUP_GRID_Y = 20;\nconst CLEANUP_GAP_X = 2 * CLEANUP_GRID_X;\nconst CLEANUP_GAP_Y = CLEANUP_GRID_Y;\nconst CLEANUP_MAX_SHIFT_STEPS = 400;\nconst CLEANUP_FANOUT_GAP_X = 4 * CLEANUP_GRID_X;\nconst CLEANUP_OP_HEIGHT = 31;\nlet sideChainTops = new Set();\nlet lastFanSlots = new Map();\nlet fixedRects = [];\nlet selectedSet = new Set();\nconst CLEANUP_LINK_GAP_MIN_LINKS = 2;\nconst CLEANUP_LINK_GAP_MAX_LINKS = 10;\nconst CLEANUP_LINK_GAP_MIN_OPS = 2;\nconst CLEANUP_LINK_GAP_MAX_OPS = 5;\nconst CLEANUP_SMALL_BRANCH_FACTOR = 2;\nconst CLEANUP_FANOUT_MIN_CHILDREN = 3;\n\nfunction snapUp(v, grid)\n{\n    return Math.ceil(v / grid) * grid;\n}\n\nfunction snapNearest(v, grid)\n{\n    return Math.round(v / grid) * grid;\n}\n\n// incoming links of an op that come from ops in the set, in port order\nfunction linksFromSet(op, set)\n{\n    const result = [];\n    for (const portIn of op.portsIn)\n        for (const link of portIn.links)\n            if (set.has(link.portOut.op)) result.push({ \"parent\": link.portOut.op, \"portOut\": link.portOut, \"portIn\": portIn });\n    return result;\n}\n\n// the op above: the one linked to the first linked input port\nfunction primaryParent(op, set)\n{\n    const links = linksFromSet(op, set);\n    return links.length ? links[0].parent : null;\n}\n\n// rows by longest link path from the ops without parents in the set, so every op is below all ops linked to its inputs.\n// null if the links form a cycle, then the paths never stop growing\nfunction layerOps(ops, set, sideChains)\n{\n    const parentsOf = (o) => linksFromSet(o, set).map((l) => l.parent).concat(sideChains.has(o) ? [sideChains.get(o).above] : []);\n    const layer = new Map(ops.map((o) => [o, 0]));\n    for (let pass = 0; pass <= ops.length; pass++)\n    {\n        let changed = false;\n        for (const o of ops)\n            for (const parent of parentsOf(o))\n                if (layer.get(o) < layer.get(parent) + 1)\n                {\n                    layer.set(o, layer.get(parent) + 1);\n                    changed = true;\n                }\n\n        if (!changed)\n        {\n            pullDownToChildren(ops, set, layer, sideChains);\n            const layers = [];\n            for (const o of ops)(layers[layer.get(o)] = layers[layer.get(o)] || []).push(o);\n            return layers.filter(Boolean);\n        }\n    }\n    return null;\n}\n\n// the distinct ops in the set linked to the outputs of op, in the order of its output links\nfunction childOpsInSet(op, set)\n{\n    const children = [];\n    for (const portOut of op.portsOut)\n        for (const link of portOut.links)\n            if (set.has(link.portIn.op) && !children.includes(link.portIn.op)) children.push(link.portIn.op);\n    return children;\n}\n\n// connected ops as close as possible: every op with children moves down to the row right above its highest child\nfunction pullDownToChildren(ops, set, layer, sideChains)\n{\n    const children = new Map(ops.map((o) => [o, childOpsInSet(o, set)]));\n    for (const [source, sideChain] of sideChains) children.get(sideChain.above).push(source);\n    for (let pass = 0; pass <= ops.length; pass++)\n    {\n        let changed = false;\n        for (const o of ops)\n        {\n            if (!children.get(o).length) continue;\n            const above = Math.min(...children.get(o).map((c) => layer.get(c))) - 1;\n            if (layer.get(o) < above)\n            {\n                layer.set(o, above);\n                changed = true;\n            }\n        }\n        if (!changed) return;\n    }\n}\n\n// moves rect to the nearest spot, in grid steps, where it is not too close to any placed rect. it can always move right and down,\n// left and up only if allowed. returns false if there is no free spot within the search distance\nfunction moveToNearestFreeSpot(rect, placed, allowLeft, allowUp)\n{\n    const startX = rect.x;\n    const startY = rect.y;\n    for (let distance = 0; distance <= CLEANUP_MAX_SHIFT_STEPS; distance++)\n        for (let stepsY = 0; stepsY <= distance; stepsY++)\n        {\n            const stepsX = distance - stepsY;\n            for (const dirX of stepsX ? [1, -1] : [1])\n                for (const dirY of stepsY ? [1, -1] : [1])\n                {\n                    if ((dirX < 0 && !allowLeft) || (dirY < 0 && !allowUp)) continue;\n                    rect.x = startX + dirX * stepsX * CLEANUP_GRID_X;\n                    rect.y = startY + dirY * stepsY * CLEANUP_GRID_Y;\n                    if (!placed.some((p) => rectsTooClose(rect, p))) return true;\n                }\n        }\n    return false;\n}\n\nfunction snapDown(v, grid)\n{\n    return Math.floor(v / grid) * grid;\n}\n\n// side chains: a linear chain of ops starting at a source op (no parents) that feeds a not-first input of another op, the anchor\n// (e.g. Timer -> CircleCoordinates -> Transform.posX). it goes between the anchor and the op above the anchor, which is placed first.\n// returns a map source op -> { chain, anchor, link, above }\nfunction findSideChains(ops, set)\n{\n    const sideChains = new Map();\n    const inChain = new Set();\n    for (const anchor of ops)\n    {\n        const above = primaryParent(anchor, set);\n        if (!above) continue;\n\n        for (const link of linksFromSet(anchor, set))\n        {\n            const last = link.parent;\n            if (last == above || inChain.has(last)) continue;\n            if (childOpsInSet(last, set).length != 1 && linksFromSet(last, set).length) continue;\n\n            const chain = [last];\n            for (;;)\n            {\n                const parents = [...new Set(linksFromSet(chain[0], set).map((l) => l.parent))];\n                if (parents.length != 1 || parents[0] == above || chain.includes(parents[0]) || childOpsInSet(parents[0], set).length != 1) break;\n                chain.unshift(parents[0]);\n            }\n            chain.forEach((o) => inChain.add(o));\n            sideChains.set(chain[0], { \"chain\": chain, \"anchor\": anchor, \"link\": link, \"above\": above });\n        }\n    }\n    return sideChains;\n}\n\n// a side chain source right below the op above its anchor, with the chain's output port above the input of the anchor it feeds,\n// so the anchor moves down below the chain and no cable crosses the op above\nfunction sideChainRect(source, sideChain, set, pos, fanSlots)\n{\n    const above = pos.get(sideChain.above);\n    const last = sideChain.chain[sideChain.chain.length - 1];\n    const chainOffset = sideChain.chain.slice(1).reduce((sum, o) => sum + childOffsetX(o, set), 0);\n    const x = childX(sideChain.anchor, set, pos, fanSlots) + portCenterX(sideChain.anchor, sideChain.link.portIn) - portCenterX(last, sideChain.link.portOut) - chainOffset;\n    const parentsBottom = linksFromSet(source, set).map((l) => pos.get(l.parent).y + pos.get(l.parent).h + childGap(l.parent, set));\n    return opRect(source, snapNearest(x, CLEANUP_GRID_X), snapUp(Math.max(above.y + above.h + CLEANUP_GAP_Y, ...parentsBottom), CLEANUP_GRID_Y));\n}\n\n// other source ops go right above their highest child, using the positions of a first layout pass. returns a map source op -> { x, y }\nfunction sourceHints(ops, set, firstPos, sideChains)\n{\n    const hints = new Map();\n    for (const source of ops)\n    {\n        if (!selectedSet.has(source) || primaryParent(source, set) || sideChains.has(source)) continue;\n        const sourceChildren = childOpsInSet(source, set);\n        if (!sourceChildren.length) continue;\n\n        const first = firstPos.get(source);\n        const highestChild = Math.min(...sourceChildren.map((c) => firstPos.get(c).y));\n        hints.set(source, { \"x\": first.x, \"y\": snapDown(highestChild - first.h - childGap(source, set), CLEANUP_GRID_Y) });\n    }\n    return hints;\n}\n\n// position of the link to child among all outgoing links of parent, so split children keep the order of the parent's ports\nfunction outLinkIndex(parent, child)\n{\n    let index = 0;\n    for (const portOut of parent.portsOut)\n        for (const link of portOut.links)\n        {\n            if (link.portIn.op == child) return index;\n            index++;\n        }\n    return index;\n}\n\n// distance to the ops below grows with the number of outgoing links: 2 links 2 op heights, up to 5 op heights at 10 links\nfunction childGap(parent, set)\n{\n    const links = parent.portsOut.reduce((sum, p) => sum + p.links.filter((l) => set.has(l.portIn.op)).length, 0);\n    if (links < CLEANUP_LINK_GAP_MIN_LINKS) return CLEANUP_GAP_Y;\n\n    const t = (Math.min(links, CLEANUP_LINK_GAP_MAX_LINKS) - CLEANUP_LINK_GAP_MIN_LINKS) / (CLEANUP_LINK_GAP_MAX_LINKS - CLEANUP_LINK_GAP_MIN_LINKS);\n    return (CLEANUP_LINK_GAP_MIN_OPS + t * (CLEANUP_LINK_GAP_MAX_OPS - CLEANUP_LINK_GAP_MIN_OPS)) * CLEANUP_OP_HEIGHT;\n}\n\nfunction rectsTooClose(a, b)\n{\n    return a.x < b.x + b.w + CLEANUP_GAP_X && b.x < a.x + a.w + CLEANUP_GAP_X && a.y < b.y + b.h + CLEANUP_GAP_Y && b.y < a.y + a.h + CLEANUP_GAP_Y;\n}\n\nfunction opRect(o, x = o.uiAttribs.translate.x, y = o.uiAttribs.translate.y)\n{\n    const glOp = gui.patchView.patchRenderer.getGlOp(o);\n    return { \"x\": x, \"y\": y, \"w\": glOp.w, \"h\": glOp.h };\n}\n\n// right below the lowest of its parents, further below a parent it is one of many children of (fan), so the cables are visible;\n// source ops at their hint, without any links at their old y, otherwise at startY\nfunction opY(o, set, pos, startY, hints, fanSlots)\n{\n    const fanParent = fanSlots.has(o) ? fanSlots.get(o).parent : null;\n    const links = linksFromSet(o, set);\n    if (links.length) return snapUp(Math.max(...links.map((l) =>\n    {\n        const p = pos.get(l.parent);\n        return p.y + p.h + childGap(l.parent, set);\n    })), CLEANUP_GRID_Y);\n    if (hints.has(o)) return hints.get(o).y;\n    if (!childOpsInSet(o, set).length) return snapNearest(o.uiAttribs.translate.y, CLEANUP_GRID_Y);\n    return startY;\n}\n\n// places the ops row by row: every op at the x of the op above until it splits, split children side by side in port order,\n// source ops at their hint or their old x. an op in the way of another moves to the nearest free x. snapped to the grid.\n// returns a map op -> { x, y, w, h }, or a string why it is not possible\nfunction placeOps(layers, set, startY, hints, sideChains, fanRows)\n{\n    const placed = [...fixedRects];\n    const pos = new Map();\n    const fanSlots = new Map();\n    lastFanSlots = fanSlots;\n    const extents = new Map();\n    const extentOf = (o) => subtreeExtent(o, set, sideChains, extents);\n\n    for (const row of layers)\n    {\n        const desired = new Map();\n        const order = new Map();\n        for (const o of row)\n        {\n            const parent = primaryParent(o, set);\n            if (!selectedSet.has(o)) desired.set(o, o.uiAttribs.translate.x);\n            else if (sideChains.has(o)) desired.set(o, sideChainRect(o, sideChains.get(o), set, pos, fanSlots).x);\n            else if (parent) desired.set(o, childX(o, set, pos, fanSlots));\n            else desired.set(o, hints.has(o) ? hints.get(o).x : snapNearest(o.uiAttribs.translate.x, CLEANUP_GRID_X));\n            order.set(o, parent ? outLinkIndex(parent, o) : 0);\n        }\n        row.sort((a, b) => (desired.get(a) - desired.get(b)) || (order.get(a) - order.get(b)) || (a.uiAttribs.translate.x - b.uiAttribs.translate.x));\n\n        const lastChild = new Map();\n        for (const o of row)\n        {\n            if (isUnconnected(o, set)) continue;\n            if (!selectedSet.has(o))\n            {\n                pos.set(o, opRect(o));\n                addFanSlots(o, pos.get(o), set, fanSlots, extentOf);\n                continue;\n            }\n            const parent = primaryParent(o, set);\n            const fanSlot = fanSlots.get(o);\n            const sideChain = sideChains.get(o);\n            const sibling = parent && !fanSlot && !sideChain ? lastChild.get(parent) : null;\n            const rect = sideChain ? sideChainRect(o, sideChain, set, pos, fanSlots) : opRect(o, desired.get(o), opY(o, set, pos, startY, hints, fanSlots));\n            if (sibling) rect.x = Math.max(rect.x, snapUp(siblingMinX(sibling, o, set, sideChains, extentOf), CLEANUP_GRID_X));\n            if (fanSlot && fanRows.has(fanSlot.parent)) rect.y = Math.max(rect.y, snapUp(pos.get(fanSlot.parent).y + fanRows.get(fanSlot.parent), CLEANUP_GRID_Y));\n\n            const allowLeft = !sibling && !(fanSlot && fanSlot.index > 0);\n            if (!moveToNearestFreeSpot(rect, placed, allowLeft, !parent && !sideChain)) return \"no free place found for op \" + o.id + \" (\" + o.getTitle() + \")\";\n            placed.push(rect);\n            pos.set(o, rect);\n            if (parent && !fanSlot && !sideChain) lastChild.set(parent, { \"x\": rect.x, \"op\": o });\n            addFanSlots(o, rect, set, fanSlots, extentOf);\n        }\n    }\n\n    // unconnected ops last, at the free spot nearest to where they were, so they do not block the connected ones\n    for (const o of layers.flat().filter((op) => isUnconnected(op, set)))\n    {\n        if (!selectedSet.has(o))\n        {\n            pos.set(o, opRect(o));\n            continue;\n        }\n        const rect = opRect(o, snapNearest(o.uiAttribs.translate.x, CLEANUP_GRID_X), snapNearest(o.uiAttribs.translate.y, CLEANUP_GRID_Y));\n        if (!moveToNearestFreeSpot(rect, placed, true, true)) return \"no free place found for op \" + o.id + \" (\" + o.getTitle() + \")\";\n        placed.push(rect);\n        pos.set(o, rect);\n    }\n    return pos;\n}\n\nfunction isUnconnected(o, set)\n{\n    return !linksFromSet(o, set).length && !childOpsInSet(o, set).length;\n}\n\nfunction portCenterX(op, port)\n{\n    return op.getPortPosX(port.name, null, true) || 0;\n}\n\n// x below the op above: in a fan slot if it is one of many children of one output port, at the same x if it is linked by its first input port,\n// otherwise with its input port right below the output port, so the cable is straight\nfunction childX(o, set, pos, fanSlots)\n{\n    if (fanSlots.has(o)) return fanSlots.get(o).x;\n    return snapNearest(pos.get(primaryParent(o, set)).x + childOffsetX(o, set), CLEANUP_GRID_X);\n}\n\n// the children of op that hang below it (op is the op above them), per output port in link order, each child only once\nfunction childrenByPort(op, set)\n{\n    const seen = new Set();\n    return op.portsOut.map((portOut) => (\n    {\n        \"portOut\": portOut,\n        \"children\": portOut.links.map((l) => l.portIn.op).filter((c) =>\n        {\n            if (seen.has(c) || !set.has(c) || primaryParent(c, set) != op || sideChainTops.has(c)) return false;\n            seen.add(c);\n            return true;\n        })\n    }));\n}\n\n// x of a child relative to the op above it: the same x if linked by its first input port, otherwise its input port below the output port\nfunction childOffsetX(child, set)\n{\n    const link = linksFromSet(child, set)[0];\n    return portCenterX(link.parent, link.portOut) - portCenterX(child, link.portIn);\n}\n\n// the horizontal room an op and everything hanging below it need (side chains, fans, children side by side),\n// relative to its x and laid out like placeOps does, so neighbouring columns do not run into each other. returns { left, right }\nfunction subtreeExtent(o, set, sideChains, memo)\n{\n    if (memo.has(o)) return memo.get(o);\n    const ext = { \"left\": 0, \"right\": opRect(o).w };\n    memo.set(o, ext);\n\n    for (const sideChain of sideChains.values())\n    {\n        if (sideChain.anchor != o) continue;\n        const last = sideChain.chain[sideChain.chain.length - 1];\n        const x = portCenterX(o, sideChain.link.portIn) - portCenterX(last, sideChain.link.portOut);\n        ext.left = Math.min(ext.left, x);\n        ext.right = Math.max(ext.right, x + Math.max(...sideChain.chain.map((c) => opRect(c).w)));\n    }\n\n    let prev = null;\n    for (const { portOut, children } of childrenByPort(o, set))\n    {\n        if (children.length >= CLEANUP_FANOUT_MIN_CHILDREN)\n        {\n            const total = children.reduce((sum, c) => sum + extentWidth(subtreeExtent(c, set, sideChains, memo)), 0) + (children.length - 1) * CLEANUP_FANOUT_GAP_X;\n            const start = portCenterX(o, portOut) - total / 2;\n            ext.left = Math.min(ext.left, start);\n            ext.right = Math.max(ext.right, start + total);\n            continue;\n        }\n\n        for (const child of children)\n        {\n            const childExt = subtreeExtent(child, set, sideChains, memo);\n            let x = childOffsetX(child, set);\n            if (prev) x = Math.max(x, siblingMinX(prev, child, set, sideChains, (c) => subtreeExtent(c, set, sideChains, memo)));\n            ext.left = Math.min(ext.left, x + childExt.left);\n            ext.right = Math.max(ext.right, x + childExt.right);\n            prev = { \"x\": x, \"op\": child };\n        }\n    }\n    return ext;\n}\n\nfunction extentWidth(ext)\n{\n    return ext.right - ext.left;\n}\n\n// number of ops in the branch below an op, including its side chains\nfunction subtreeSize(o, set, sideChains)\n{\n    let size = 1;\n    for (const sideChain of sideChains.values())\n        if (sideChain.anchor == o) size += sideChain.chain.length;\n    for (const { children } of childrenByPort(o, set))\n        for (const c of children) size += subtreeSize(c, set, sideChains);\n    return size;\n}\n\n// leftmost x of a child next to its previous sibling prev { x, op }: next to the previous sibling's whole branch,\n// but a much smaller branch goes right next to the previous sibling op, so it stays close to its parent\nfunction siblingMinX(prev, o, set, sideChains, extentOf)\n{\n    const small = subtreeSize(o, set, sideChains) * CLEANUP_SMALL_BRANCH_FACTOR <= subtreeSize(prev.op, set, sideChains);\n    const prevRight = small ? prev.x + opRect(prev.op).w : prev.x + extentOf(prev.op).right;\n    return prevRight + CLEANUP_GAP_X - extentOf(o).left;\n}\n\n// many children on one output port are spread with a wider gap, so the cables are visible, and centered below that port.\n// every child gets the room of its whole subtree\nfunction addFanSlots(op, rect, set, fanSlots, extentOf)\n{\n    for (const { portOut, children } of childrenByPort(op, set))\n    {\n        if (children.length < CLEANUP_FANOUT_MIN_CHILDREN) continue;\n\n        const extents = children.map(extentOf);\n        const total = extents.reduce((sum, e) => sum + extentWidth(e), 0) + (children.length - 1) * CLEANUP_FANOUT_GAP_X;\n        let x = rect.x + portCenterX(op, portOut) - total / 2;\n        children.forEach((c, i) =>\n        {\n            fanSlots.set(c, { \"x\": snapNearest(x - extents[i].left, CLEANUP_GRID_X), \"index\": i, \"parent\": op });\n            x += extentWidth(extents[i]) + CLEANUP_FANOUT_GAP_X;\n        });\n    }\n}\n\n// rows following the links with connected ops as close together as possible. other ops in the way are handled by makeRoomBelow.\n// a first pass finds where the ops fed by side chains end up, the second pass puts the side chains next to them.\n// returns a map op -> { x, y, w, h }, or a string why the layout is not possible\nfunction layoutGroup(ops)\n{\n    const set = new Set(ops);\n    let sideChains = findSideChains(ops, set);\n    let layers = layerOps(ops, set, sideChains);\n    if (!layers)\n    {\n        sideChains = new Map();\n        layers = layerOps(ops, set, sideChains);\n    }\n    sideChainTops = new Set(sideChains.keys());\n    if (!layers) return \"the links between the ops form a cycle\";\n\n    const startY = snapNearest(Math.min(...ops.map((o) => o.uiAttribs.translate.y)), CLEANUP_GRID_Y);\n    const firstPos = placeOps(layers, set, startY, new Map(), sideChains, new Map());\n    if (typeof firstPos == \"string\") return firstPos;\n\n    // all children of a fan in one row, as far below the fan op as the lowest of them was in the first pass\n    const fanRows = new Map();\n    for (const [child, slot] of lastFanSlots)\n    {\n        const dy = firstPos.get(child).y - firstPos.get(slot.parent).y;\n        fanRows.set(slot.parent, Math.max(fanRows.has(slot.parent) ? fanRows.get(slot.parent) : dy, dy));\n    }\n\n    return placeOps(layers, set, startY, sourceHints(ops, set, firstPos, sideChains), sideChains, fanRows);\n}\n\n// groups of ops that are linked with each other, biggest first\nfunction connectedGroups(ops, set)\n{\n    const groupOf = new Map();\n    const groups = [];\n    for (const start of ops)\n    {\n        if (groupOf.has(start)) continue;\n        const group = [];\n        const todo = [start];\n        groupOf.set(start, group);\n        while (todo.length)\n        {\n            const o = todo.pop();\n            group.push(o);\n            const linked = linksFromSet(o, set).map((l) => l.parent).concat(childOpsInSet(o, set));\n            for (const other of linked)\n                if (!groupOf.has(other))\n                {\n                    groupOf.set(other, group);\n                    todo.push(other);\n                }\n        }\n        groups.push(group);\n    }\n    return groups.sort((a, b) => b.length - a.length);\n}\n\n// every group of linked ops is laid out on its own, then placed as a block at the free spot nearest to where the group was,\n// so unrelated groups do not push each other around\nfunction layoutOps(ops)\n{\n    selectedSet = new Set(ops);\n    const all = [...new Set(ops.concat(visiblePatchOps().filter((o) => o.uiAttribs.translate && gui.patchView.patchRenderer.getGlOp(o))))];\n    fixedRects = all.filter((o) => !selectedSet.has(o)).map((o) => opRect(o));\n\n    const result = new Map();\n    for (const group of connectedGroups(all, new Set(all)))\n    {\n        if (!group.some((o) => selectedSet.has(o))) continue;\n\n        const pos = layoutGroup(group);\n        if (typeof pos == \"string\") return pos;\n\n        for (const [o, p] of pos)\n        {\n            if (!selectedSet.has(o)) continue;\n            result.set(o, p);\n            fixedRects.push(p);\n        }\n    }\n    return result;\n}\n\n// the other ops of the subpatch that the layout would touch, and all below their top, move down together until the layout is free.\n// moving all of them by the same amount keeps their own layout and can not create new overlaps between them.\n// returns a map op -> { x, y, w, h } of the ops to move\nfunction makeRoomBelow(pos)\n{\n    const layout = [...pos.values()];\n    const others = visiblePatchOps()\n        .filter((o) => !pos.has(o) && o.uiAttribs.translate && gui.patchView.patchRenderer.getGlOp(o))\n        .map((o) => ({ \"op\": o, \"rect\": opRect(o) }));\n\n    const touching = others.filter((o) => layout.some((p) => rectsTooClose(o.rect, p)));\n    if (!touching.length) return new Map();\n\n    const top = Math.min(...touching.map((o) => o.rect.y));\n    const below = others.filter((o) => o.rect.y >= top);\n\n    const left = Math.min(...layout.map((p) => p.x));\n    const right = Math.max(...layout.map((p) => p.x + p.w));\n    const bottom = Math.max(...layout.map((p) => p.y + p.h));\n    const inColumn = below.filter((o) => o.rect.x < right + CLEANUP_GAP_X && left < o.rect.x + o.rect.w + CLEANUP_GAP_X);\n    const shift = snapUp(Math.max(...inColumn.map((o) => bottom + CLEANUP_GAP_Y - o.rect.y)), CLEANUP_GRID_Y);\n\n    return new Map(below.map((o) => [o.op, { ...o.rect, \"y\": o.rect.y + shift }]));\n}\n\n// moves the ops to their new positions as one undo step, returns the number of moved ops\nfunction applyOpPositions(pos)\n{\n    let moved = 0;\n    const undoGroup = CABLES.UI.undo.startGroup();\n    for (const [o, p] of pos)\n    {\n        if (o.uiAttribs.translate.x == p.x && o.uiAttribs.translate.y == p.y) continue;\n        gui.patchView.setOpPos(o, p.x, p.y);\n        moved++;\n    }\n    CABLES.UI.undo.endGroup(undoGroup, \"Tidy up ops\");\n    return moved;\n}\n\n// registers the tools of this file, called by buildMcpServer\nfunction registerTidyUpTools(server)\n{\n    server.tool(\n        \"tidy-up-ops\",\n        \"tidy up the layout of ops: arranges them in rows following their links (every op below all ops linked to its inputs), each op at the x of the op above until the links split, split children side by side in port order. ops never overlap. unselected ops are never moved, the selected ops are placed around them. links may cross. snapped to the grid. works on the selected ops, or on opIds; all have to be in the current subpatch. undoable as one step. if no valid layout is found (link cycle, no free place) nothing is changed and the reason is returned.\", { \"opIds\": z.array(z.string()).optional(), \"dryRun\": z.boolean().optional() },\n        ({ opIds, dryRun }) =>\n        {\n            logMcp(\"tidy up ops\");\n\n            let ops = gui.patchView.getSelectedOps();\n            if (opIds)\n            {\n                ops = opIds.map((opId) => CABLES.patch.getOpById(opId));\n                const missing = opIds.filter((opId, i) => !ops[i]);\n                if (missing.length) return respondError(\"no op found with id \" + missing.join(\", \"));\n            }\n            if (!ops.length) ops = visiblePatchOps();\n\n            const sub = gui.patchView.getCurrentSubPatch();\n            const outside = ops.filter((o) => (o.uiAttribs.subPatch || 0) != sub || !o.uiAttribs.translate || !gui.patchView.patchRenderer.getGlOp(o));\n            if (outside.length) return respondError(\"ops not in the current subpatch: \" + outside.map((o) => o.id).join(\", \"));\n\n            const pos = layoutOps(ops);\n            if (typeof pos == \"string\") return respondError(\"nothing changed: \" + pos);\n\n            if (dryRun) return respondText([...pos].map(([o, p]) => o.id + \" \" + p.x + \",\" + p.y).join(\"\\n\"));\n\n            const moved = applyOpPositions(pos);\n            fitPatchView(ops);\n            return respondText(JSON.stringify({ \"ops\": ops.length, \"moved\": moved, \"rows\": new Set([...pos.values()].map((p) => p.y)).size }));\n        }\n    );\n}\n",};
// animated ports: keyframes and easings

const EASING_NAME_CLIP = "Clip";
const easingConverter = new CABLES.Anim();

// finds an animatable port (number input) of an op in the patch, returns { port } or { error }
function getAnimatablePort(opId, portName)
{
    const targetOp = CABLES.patch.getOpById(opId);
    if (!targetOp) return { "error": "no op found with id " + opId };

    const port = targetOp.getPort(portName);
    if (!port) return { "error": "no port named \"" + portName + "\" on op " + opId };
    if (port.direction !== CABLES.Port.DIR_IN || port.type !== CABLES.Port.TYPE_VALUE) return { "error": "port \"" + portName + "\" on op " + opId + " is not a number input port, only those can be animated" };

    return { "port": port };
}

// easing names as shown in the timeline, the anim easing constants are not in the order of Anim.EASINGNAMES.
// clip easing is left out, it needs a clip anim to work
function easingNames()
{
    return CABLES.Anim.EASINGNAMES.filter((n) => n != EASING_NAME_CLIP);
}

function easingByName(name)
{
    const names = easingNames();
    for (let i = 0; i < names.length; i++)
        if (names[i].toLowerCase() == String(name).toLowerCase()) return easingConverter.easingFromString(names[i]);
    return null;
}

function easingName(easing)
{
    const names = easingNames();
    for (let i = 0; i < names.length; i++)
        if (easingConverter.easingFromString(names[i]) === easing) return names[i];
    return String(easing);
}

function portAnimState(port)
{
    return { "animated": port.isAnimated(), "anim": port.anim ? port.anim.getSerialized() : null };
}

function applyPortAnimState(opId, portName, state)
{
    const o = CABLES.patch.getOpById(opId);
    if (!o) return;
    const p = o.getPort(portName);
    if (!p) return;

    p.setAnimated(state.animated);
    if (state.animated && state.anim)
    {
        p.anim.deserialize(state.anim, true);
        p.anim.loop = state.anim.loop || CABLES.Anim.LOOP_OFF;
        p.anim.emitEvent(CABLES.Anim.EVENT_CHANGE, p.anim);
    }
    o.patch.emitEvent(CABLES.Port.EVENT_ANIM_UPDATED, o, p, p.anim);
    gui.savedState.setUnSaved("mcpAnim", o.getSubPatch());
    if (gui.patchView.isCurrentOp(o)) o.refreshParams();
}

// runs change(port) and registers one undo step that restores the animation state of the port from before
function changePortAnimUndoable(opId, portName, title, change)
{
    const port = CABLES.patch.getOpById(opId).getPort(portName);
    const oldState = portAnimState(port);

    change(port);
    if (port.anim) port.anim.emitEvent(CABLES.Anim.EVENT_CHANGE, port.anim);
    applyPortAnimState(opId, portName, portAnimState(port));

    const newState = portAnimState(port);
    CABLES.UI.undo.add(
    {
        "title": title,
        "context": { "portname": portName },
        "undo": () => { applyPortAnimState(opId, portName, oldState); },
        "redo": () => { applyPortAnimState(opId, portName, newState); }
    });
}

function portAnimInfo(port)
{
    const anim = port.anim;
    const time = CABLES.patch.timer.getTime();
    const info = { "animated": port.isAnimated(), "time": round3(time), "value": port.get() };
    if (!anim) return info;

    info.loop = ["off", "repeat", "mirror", "offset"][anim.getLoop()] || anim.getLoop();
    info.length = anim.keys.length ? round3(anim.lastKey.time) : 0;
    info.valueAtTime = anim.keys.length ? anim.getValue(time) : null;
    info.keys = [];
    for (let i = 0; i < anim.keys.length; i++)
        info.keys.push({ "time": round3(anim.keys[i].time), "value": anim.keys[i].value, "easing": easingName(anim.keys[i].getEasing()) });
    return info;
}

function round3(v)
{
    return Math.round(v * 1000) / 1000;
}

// registers the tools of this file, called by buildMcpServer
function registerAnimTools(server)
{
    server.tool(
        "timeline",
        "control the timeline: play (true plays, false pauses) and time (jump to a time in seconds). viewStart/viewLength scroll/zoom the timeline panel so it shows viewLength seconds starting at viewStart (animated, the reported view is from before the change). without arguments it only reports the current time, whether it is playing and, if the timeline panel is open, its view. animated ports and Ops.TimeLine.* ops follow this time.", { "play": z.boolean().optional(), "time": z.number().optional(), "viewStart": z.number().optional(), "viewLength": z.number().optional() },
        ({ play, time, viewStart, viewLength }) =>
        {
            const timer = CABLES.patch.timer;
            logMcp("timeline" + (play !== undefined ? (play ? " play" : " pause") : "") + (time !== undefined ? " time " + time : ""));

            if (time !== undefined) timer.setTime(time);
            if (play === true) timer.play();
            if (play === false) timer.pause();

            const result = { "time": round3(timer.getTime()), "playing": timer.isPlaying() };
            const glTimeline = gui.glTimeline;
            if (glTimeline)
            {
                result.view = { "start": round3(glTimeline.view.timeLeft), "length": round3(glTimeline.view.visibleTime), "saved": glTimeline.savePatchData().view };
                if (viewLength !== undefined) glTimeline.view.setZoomLength(viewLength);
                if (viewStart !== undefined) glTimeline.view.scrollTo(viewStart);
            }
            else if (viewStart !== undefined || viewLength !== undefined) return respondError("timeline is not open, run the command \"Show timeline\" first");

            return respondText(JSON.stringify(result));
        }
    );

    server.tool(
        "set-port-animated",
        "make a number input port animated (keyframed by the timeline) or not animated anymore. a newly animated port gets a first keyframe with its current value at the current timeline time. undoable. the same way Ops.TimeLine.Anim has an animated \"Value\" port whose anim can be reused by linking its \"Anim\" output to several Ops.TimeLine.AnimGetValue ops.", { "opId": z.string(), "portName": z.string(), "animated": z.boolean() },
        ({ opId, portName, animated }) =>
        {
            logMcp((animated ? "animate " : "unanimate ") + opLabel(opId) + "." + portName);

            const found = getAnimatablePort(opId, portName);
            if (found.error) return respondError(found.error);

            if (found.port.isAnimated() != animated)
                changePortAnimUndoable(opId, portName, (animated ? "Animate " : "Unanimate ") + portName, (port) => { port.setAnimated(animated); });

            return respondText(JSON.stringify(portAnimInfo(found.port)));
        }
    );

    server.tool(
        "get-anim",
        "get the animation of a port: whether it is animated, its keyframes (time in seconds, value, easing), loop mode, length (time of the last keyframe), the current timeline time and the value at that time.", { "opId": z.string(), "portName": z.string() },
        ({ opId, portName }) =>
        {
            logMcp("get anim " + opLabel(opId) + "." + portName);

            const found = getAnimatablePort(opId, portName);
            if (found.error) return respondError(found.error);

            return respondText(JSON.stringify(portAnimInfo(found.port)));
        }
    );

    server.tool(
        "set-keyframes",
        "add or change keyframes of a number input port, the port is made animated if it is not yet. keys is a list of { time (seconds), value, easing (optional) }, a key at an existing time replaces it. easing is the curve from this key to the next one, one of: " + easingNames().join(", ") + " (default linear). clear=true removes all existing keys first. loop sets the loop mode after the last key: off, repeat, mirror or offset. undoable as one step.",
        {
            "opId": z.string(),
            "portName": z.string(),
            "keys": z.array(z.object({ "time": z.number(), "value": z.number(), "easing": z.string().optional() })),
            "clear": z.boolean().optional(),
            "loop": z.enum(["off", "repeat", "mirror", "offset"]).optional()
        },
        ({ opId, portName, keys, clear, loop }) =>
        {
            logMcp("set " + keys.length + " keyframes " + opLabel(opId) + "." + portName);

            const found = getAnimatablePort(opId, portName);
            if (found.error) return respondError(found.error);
            if (clear && keys.length == 0) return respondError("clear needs at least one key, use set-port-animated to remove the animation");

            for (let i = 0; i < keys.length; i++)
                if (keys[i].easing !== undefined && easingByName(keys[i].easing) === null) return respondError("unknown easing \"" + keys[i].easing + "\", use one of: " + easingNames().join(", "));

            changePortAnimUndoable(opId, portName, "Keyframes " + portName, (port) =>
            {
                if (!port.isAnimated()) port.setAnimated(true);
                if (clear) port.anim.clear();

                for (let i = 0; i < keys.length; i++)
                {
                    const key = port.anim.setValue(keys[i].time, keys[i].value);
                    if (keys[i].easing !== undefined) key.setEasing(easingByName(keys[i].easing));
                }
                port.anim.sortKeys();

                if (loop !== undefined) port.anim.setLoop(["off", "repeat", "mirror", "offset"].indexOf(loop));
            });

            return respondText(JSON.stringify(portAnimInfo(found.port)));
        }
    );

    server.tool(
        "delete-keyframes",
        "delete keyframes of an animated port by their times in seconds (see get-anim). an animation needs at least one key, to remove the whole animation use set-port-animated with animated=false. undoable as one step.", { "opId": z.string(), "portName": z.string(), "times": z.array(z.number()) },
        ({ opId, portName, times }) =>
        {
            logMcp("delete " + times.length + " keyframes " + opLabel(opId) + "." + portName);

            const found = getAnimatablePort(opId, portName);
            if (found.error) return respondError(found.error);
            if (!found.port.isAnimated()) return respondError("port \"" + portName + "\" on op " + opId + " is not animated");

            const anim = found.port.anim;
            const toDelete = [];
            const notFound = [];
            for (let i = 0; i < times.length; i++)
            {
                const key = anim.keys.find((k) => Math.abs(k.time - times[i]) < KEYFRAME_TIME_TOLERANCE);
                if (key) toDelete.push(key);
                else notFound.push(times[i]);
            }

            if (notFound.length) return respondError("no keyframe at time " + notFound.join(", ") + ", nothing deleted");
            if (toDelete.length >= anim.keys.length) return respondError("that would delete all keyframes, use set-port-animated with animated=false to remove the animation");

            changePortAnimUndoable(opId, portName, "Delete keyframes " + portName, (port) =>
            {
                for (let i = 0; i < toDelete.length; i++) port.anim.remove(toDelete[i]);
            });

            return respondText(JSON.stringify(portAnimInfo(found.port)));
        }
    );
}
// the editor's console via the devtools protocol (needs electron started with --remote-debugging-port)

const DEVTOOLS_PORT = 9222;
const CONSOLE_MAX_ENTRIES = 1000;
const CONSOLE_API_LEVELS = { "debug": "verbose", "trace": "verbose", "warning": "warning", "error": "error", "assert": "error" };
let devToolsConnecting = null;

// console capture through the chrome devtools protocol, the only way to also get browser messages like
// webgl warnings, which never pass through console.*. needs electron started with --remote-debugging-port
function getJson(url)
{
    return new Promise((resolve, reject) =>
    {
        http.get(url, (res) =>
        {
            let body = "";
            res.on("data", (chunk) => { body += chunk; });
            res.on("end", () =>
            {
                try { resolve(JSON.parse(body)); }
                catch (e) { reject(e); }
            });
        }).on("error", reject);
    });
}

function addConsoleEntry(level, source, text, timestamp, url, line)
{
    const entry = { "timestamp": timestamp || Date.now(), "level": level, "source": source, "text": text };
    if (url) entry.location = url.split("/").pop() + (line !== undefined ? ":" + line : "");

    consoleEntries.push(entry);
    if (consoleEntries.length > CONSOLE_MAX_ENTRIES) consoleEntries.shift();
}

function remoteObjectToString(obj)
{
    if (obj.value !== undefined) return typeof obj.value == "string" ? obj.value : JSON.stringify(obj.value);
    return obj.description || obj.type;
}

// console args as one line, %c styling placeholders and their css arguments are dropped
function consoleArgsToString(args)
{
    const strs = args.map(remoteObjectToString);
    if (strs.length && typeof args[0].value == "string" && args[0].value.includes("%c"))
    {
        const numStyles = args[0].value.split("%c").length - 1;
        strs.splice(1, numStyles);
        strs[0] = strs[0].replace(/%c/g, "");
    }
    return strs.join(" ");
}

function onDevToolsMessage(data)
{
    const msg = JSON.parse(String(data));
    const params = msg.params;

    if (msg.method == "Log.entryAdded")
    {
        const e = params.entry;
        addConsoleEntry(e.level, e.source, e.text, e.timestamp, e.url, e.lineNumber);
    }
    else if (msg.method == "Runtime.consoleAPICalled")
    {
        const frame = params.stackTrace && params.stackTrace.callFrames[0];
        addConsoleEntry(CONSOLE_API_LEVELS[params.type] || "info", "console", consoleArgsToString(params.args), params.timestamp, frame && frame.url, frame && frame.lineNumber + 1);
    }
    else if (msg.method == "Runtime.exceptionThrown")
    {
        const d = params.exceptionDetails;
        addConsoleEntry("error", "exception", d.exception ? d.exception.description : d.text, params.timestamp, d.url, d.lineNumber + 1);
    }
}

async function openDevToolsSocket()
{
    let targets;
    try
    {
        targets = await getJson("http://127.0.0.1:" + DEVTOOLS_PORT + "/json");
    }
    catch (e)
    {
        throw new Error("devtools port " + DEVTOOLS_PORT + " not reachable (" + e.message + "), start electron with: npm run start -- --remote-debugging-port=" + DEVTOOLS_PORT);
    }

    // the editor runs in an iframe of the electron page, its messages arrive through the page's target
    const pageUrl = window.top.location.href.split("#")[0];
    const target = targets.find((t) => t.type == "page" && t.url.split("#")[0] == pageUrl);
    if (!target) throw new Error("no devtools target found for " + pageUrl + ", targets: " + targets.map((t) => t.type + " " + t.url).join(", "));

    const WebSocket = op.require("ws");
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) =>
    {
        socket.once("open", resolve);
        socket.once("error", reject);
    });

    socket.on("message", onDevToolsMessage);
    socket.on("close", () => { if (devToolsSocket === socket) devToolsSocket = null; });

    // enabling replays the messages logged so far, so start with an empty list
    consoleEntries.length = 0;
    let msgId = 0;
    for (const method of ["Log.enable", "Runtime.enable"]) socket.send(JSON.stringify({ "id": ++msgId, "method": method }));

    devToolsSocket = socket;
}

function connectDevTools()
{
    if (devToolsSocket) return Promise.resolve();
    if (!devToolsConnecting) devToolsConnecting = openDevToolsSocket().finally(() => { devToolsConnecting = null; });
    return devToolsConnecting;
}

// registers the tools of this file, called by buildMcpServer
function registerConsoleTools(server)
{
    server.tool(
        "get-console-logs",
        "read the editor's console: console.log/warn/error, uncaught exceptions and browser messages like the yellow webgl warnings (GL_INVALID_OPERATION...). needs electron started with --remote-debugging-port=9222. minLevel: verbose, info, warning or error (default info). optional str filters by text, limit is the number of newest entries (default 100), clear empties the list afterwards.", { "minLevel": z.enum(CONSOLE_LEVELS).optional(), "str": z.string().optional(), "limit": z.number().optional(), "clear": z.boolean().optional() },
        async ({ minLevel, str, limit, clear }) =>
        {
            logMcp("get console logs" + (str ? " \"" + str + "\"" : ""));

            try
            {
                await connectDevTools();
            }
            catch (e)
            {
                return respondError("could not connect to devtools: " + e.message);
            }

            const minIndex = CONSOLE_LEVELS.indexOf(minLevel || "info");
            const filter = (str || "").toLowerCase();
            const lines = consoleEntries
                .filter((e) => CONSOLE_LEVELS.indexOf(e.level) >= minIndex)
                .filter((e) => !filter || e.text.toLowerCase().includes(filter))
                .sort((a, b) => a.timestamp - b.timestamp)
                .slice(-(limit || CONSOLE_DEFAULT_LIMIT))
                .map((e) => new Date(e.timestamp).toLocaleTimeString() + " " + e.level + " [" + e.source + "] " + e.text + (e.location ? " (" + e.location + ")" : ""));

            if (clear) consoleEntries.length = 0;

            return respondText(lines.length ? lines.join("\n") : "no console entries" + (filter || minLevel ? " matching the filter" : ""));
        }
    );
}
// reading and writing op code and attachments

function getOpSource(opname)
{
    return new Promise((resolve, reject) =>
    {
        const opDoc = gui.opDocs.getOpDocByName(opname);
        if (!opDoc)
        {
            reject(new Error("no op found with name " + opname));
            return;
        }

        CABLESUILOADER.talkerAPI.send("getOpCode", { "opname": opDoc.id, "projectId": gui.patchId }, (err, rslt) =>
        {
            if (err) reject(new Error(err));
            else resolve(rslt.code);
        });
    });
}

// attachment file names always start with att_, e.g. att_inc_node.js
function attachmentFileName(name)
{
    return name.startsWith("att_") ? name : "att_" + name;
}

function getOpDocOrThrow(opname)
{
    const opDoc = gui.opDocs.getOpDocByName(opname);
    if (!opDoc) throw new Error("no op found with name " + opname);
    return opDoc;
}

async function readOpAttachment(opname, name)
{
    const opDoc = getOpDocOrThrow(opname);
    const res = await talkerSend("opAttachmentGet", { "opname": opDoc.id, "name": attachmentFileName(name) });
    if (!res || res.content === undefined || res.content === null) throw new Error("no attachment " + attachmentFileName(name) + " in op " + opname + ", see list-op-attachments");
    return res.content;
}

// writes an attachment, creates it first if the op does not have it yet
async function writeOpAttachment(opname, name, content)
{
    const opDoc = getOpDocOrThrow(opname);
    const fileName = attachmentFileName(name);
    opDoc.attachmentFiles = opDoc.attachmentFiles || [];

    let created = false;
    if (!opDoc.attachmentFiles.includes(fileName))
    {
        await talkerSend("opAttachmentAdd", { "opname": opDoc.id, "name": fileName.substring(4) });
        opDoc.attachmentFiles.push(fileName);
        created = true;
    }

    const res = await talkerSend("opAttachmentSave", { "opname": opDoc.id, "name": fileName, "content": content });
    if (res && res.data && res.data.updated) gui.patchView.store.setServerDate(res.data.updated);
    gui.emitEvent("refreshManageOp", opDoc.name);
    logMcp("saved " + opname + "/" + fileName);
    return created;
}

// ops created via mcp always live in the local namespace
const CREATE_OP_NAMESPACE = "Ops.Local.";

// creates a new op (the location follows from its name), optionally with code and attachments { "att_name": content }, and loads it.
// attachments are written afterwards, passing them to opCreate fails in electron when the project has op dirs
async function createOp(opname, code, attachments)
{
    if (!opname.startsWith(CREATE_OP_NAMESPACE) || opname.length <= CREATE_OP_NAMESPACE.length) throw new Error("op name has to start with " + CREATE_OP_NAMESPACE + ", e.g. " + CREATE_OP_NAMESPACE + "MyOp");

    const req = { "opname": opname };
    if (code) req.code = code;

    const res = await withTimeout(talkerSend("opCreate", req), 10000, "opCreate");
    if (res && res.problems && res.problems.length) throw new Error(res.problems.join(", "));

    const created = (res && res.data) || res;
    await withTimeout(new Promise((resolve) => { gui.serverOps.loadOp(created, () => { resolve(); }); }), 15000, "loadOp");

    for (const name in attachments || {}) await withTimeout(writeOpAttachment(opname, name, attachments[name]), 10000, "attachment " + name);
    if (attachments && Object.keys(attachments).length) await executeOp(opname);

    gui.opSelect().reload();
    return created;
}

// saves new op code like the op code editor does, also updates the op's editor tab if it is open
// so saving that tab later does not bring back the old code
async function saveOpCode(opname, code)
{
    const opDoc = getOpDocOrThrow(opname);
    const res = await talkerSend("saveOpCode", { "opname": opDoc.id, "code": code, "format": false });
    if (!res.success) throw new Error(res.error ? JSON.stringify(res.error) : "saving failed");
    if (res.updated) gui.patchView.store.setServerDate(res.updated);

    const tab = findOpenTab(urlName(opname));
    if (tab) tab.editor.setContent(code);
    logMcp("saved " + opname);
}

// the op code, or the content of one of its attachments when attachment is given
function readOpText(opname, attachment)
{
    return attachment ? readOpAttachment(opname, attachment) : getOpSource(opname);
}

// executes the op afterwards; the response of an edit to this op itself has to be sent before
// it restarts the mcp server, so that execution is delayed
async function writeOpText(opname, attachment, text)
{
    if (attachment) await writeOpAttachment(opname, attachment, text);
    else await saveOpCode(opname, text);

    if (opname === op.objName) setTimeout(() => { executeOp(opname); }, SELF_EXECUTE_DELAY_MS);
    else await executeOp(opname);
}

function countOccurrences(text, part)
{
    return text.split(part).length - 1;
}

// lines with their line numbers, like cat -n
function numberedLines(lines, firstLine)
{
    return lines.map((line, i) => { return (firstLine + i) + "\t" + line; }).join("\n");
}

// reloads the code of an op in all its instances in the patch
function executeOp(opname)
{
    return new Promise((resolve) =>
    {
        const timeout = setTimeout(resolve, 15000);
        gui.serverOps.execute(opname, () =>
        {
            clearTimeout(timeout);
            resolve();
        });
    });
}

// the documentation of an op as a plain object, null if there is none
function getOpDocData(objName)
{
    const opDoc = gui.opDocs.getOpDocByName(objName);
    if (!opDoc) return null;

    return {
        "name": opDoc.name,
        "id": opDoc.id,
        "summary": opDoc.summary,
        "content": opDoc.content,
        "description": opDoc.description,
        "version": opDoc.version,
        "oldVersion": opDoc.oldVersion,
        "hidden": opDoc.hidden,
        "authorName": opDoc.authorName,
        "exampleProjectId": opDoc.exampleProjectId,
        "libs": opDoc.libs,
        "coreLibs": opDoc.coreLibs,
        "dependencies": opDoc.dependencies,
        "ports": opDoc.docs ? opDoc.docs.ports : undefined,
        "layout": opDoc.layout
    };
}

// resolves any uri this server hands out (mcpfile:///, cables://op/, cables://opdoc/ or cables://patch.json) to { mimeType, text }
async function readResourceContent(uri)
{
    if (uri.startsWith("mcpfile:///"))
    {
        const tab = findOpenTab(uri.replace("mcpfile:///", ""));
        if (!tab) throw new Error("no opened file matches uri " + uri);
        return { "mimeType": "text/plain", "text": tab.editor.getContent() };
    }
    if (uri.startsWith("cables://op/"))
    {
        const code = await getOpSource(uri.replace("cables://op/", ""));
        return { "mimeType": "application/javascript", "text": code };
    }
    if (uri.startsWith("cables://opdoc/"))
    {
        const objName = uri.replace("cables://opdoc/", "");
        const doc = getOpDocData(objName);
        if (!doc) throw new Error("no op docs found for " + objName);
        return { "mimeType": "application/json", "text": JSON.stringify(doc, null, 1) };
    }
    if (uri === "cables://patch.json") return { "mimeType": "application/json", "text": JSON.stringify(op.patch.serialize()) };
    throw new Error("unsupported uri " + uri);
}

// the include attachments of an op (att_inc_*.js), in the order they are put in front of its code
function includeFileNames(opname)
{
    const files = getOpDocOrThrow(opname).attachmentFiles || [];
    const names = [];
    for (let i = 0; i < files.length; i++)
        if (files[i].startsWith("att_inc_")) names.push(files[i]);
    return names.sort();
}

// the lines that contain text, as "<prefix><line number>\t<line>"
function findLines(lines, text, prefix)
{
    const found = [];
    for (let i = 0; i < lines.length; i++)
        if (lines[i].includes(text)) found.push(prefix + (i + 1) + "\t" + lines[i]);
    return found;
}

// registers the tools of this file, called by buildMcpServer
function registerOpFileTools(server)
{
    server.tool(
        "read-op",
        "read the code of an op (or one of its attachments, att_ prefix optional) with line numbers, much cheaper than reading the whole file: fromLine/toLine limit it to a range of lines, find only lists the lines containing that text, without attachment it also searches the op's include attachments (att_inc_*.js) and prefixes each line with its file name. use edit-op-text to change it.",
        { "opname": z.string(), "attachment": z.string().optional(), "fromLine": z.number().optional(), "toLine": z.number().optional(), "find": z.string().optional() },
        async ({ opname, attachment, fromLine, toLine, find }) =>
        {
            logMcp("read op " + opname + (attachment ? "/" + attachmentFileName(attachment) : ""));

            try
            {
                const lines = (await readOpText(opname, attachment)).split("\n");

                if (find)
                {
                    const includes = attachment ? [] : includeFileNames(opname);
                    let found = findLines(lines, find, includes.length ? opname + ".js:" : "");
                    for (let i = 0; i < includes.length; i++)
                        found = found.concat(findLines((await readOpAttachment(opname, includes[i])).split("\n"), find, includes[i] + ":"));

                    return respondText(found.length ? found.join("\n") : "\"" + find + "\" not found");
                }

                const first = Math.max(1, fromLine || 1);
                const last = Math.min(lines.length, toLine || lines.length);
                return respondText(lines.length + " lines\n" + numberedLines(lines.slice(first - 1, last), first));
            }
            catch (e)
            {
                return respondError("could not read op: " + e.message);
            }
        }
    );

    server.tool(
        "edit-op-text",
        "change the code of an op (or one of its attachments, att_ prefix optional) by replacing oldText with newText, without sending the whole file. oldText has to match exactly once (copy it from read-op without the line numbers, include enough surrounding lines to make it unique), or pass replaceAll=true to replace every occurrence. the op is saved and re-executed afterwards.",
        { "opname": z.string(), "attachment": z.string().optional(), "oldText": z.string(), "newText": z.string(), "replaceAll": z.boolean().optional() },
        async ({ opname, attachment, oldText, newText, replaceAll }) =>
        {
            logMcp("edit op " + opname + (attachment ? "/" + attachmentFileName(attachment) : ""));

            try
            {
                const text = await readOpText(opname, attachment);
                const count = countOccurrences(text, oldText);

                if (!oldText || count == 0) return respondError("oldText not found, nothing changed");
                if (count > 1 && !replaceAll) return respondError("oldText found " + count + " times, add surrounding lines to make it unique or pass replaceAll=true; nothing changed");

                await writeOpText(opname, attachment, text.split(oldText).join(newText));
                return respondText("replaced " + count + " occurrence" + (count > 1 ? "s" : "") + ", op saved and executed");
            }
            catch (e)
            {
                return respondError("could not edit op: " + e.message);
            }
        }
    );

    server.tool(
        "edit-op",
        "open an op to edit and change it",
        { "opname": z.string() },
        (opts) =>
        {
            logMcp("edit op " + opts.opname);
            gui.serverOps.edit(opts.opname, false, null, true);
            return respond({ "content": [] });
        }
    );

    server.tool(
        "write-opened-resources",
        "change/write content of an opened file",
        { "uri": z.string(), "text": z.string() },
        ({ uri, text }) =>
        {
            logMcp("write file " + uriLabel(uri));
            const tab = findOpenTab(uri.replace("mcpfile:///", ""));
            if (tab)
            {
                tab.editor.setContent(text);
                tab.editor.save();
                logMcp("saved " + uriLabel(uri));
            }

            return respondText(tab ? "content updated" : "no opened file matches uri " + uri);
        }
    );

    server.tool(
        "create-op",
        "create a new op by its full name, which has to start with Ops.Local. (e.g. Ops.Local.Sdf.Sphere, other namespaces are rejected), optionally with its code and attachments as { \"att_name\": content } (att_ prefix optional). add it to the patch with add-op afterwards.",
        { "opname": z.string(), "code": z.string().optional(), "attachments": z.record(z.string()).optional() },
        async ({ opname, code, attachments }) =>
        {
            logMcp("create op " + opname);

            if (gui.opDocs.getOpDocByName(opname)) return respondError("op " + opname + " already exists, use edit-op / write-op-attachment");

            try
            {
                await createOp(opname, code, attachments);
                return respondText("created op " + opname);
            }
            catch (e)
            {
                return respondError("could not create op: " + e.message);
            }
        }
    );

    server.tool(
        "list-op-attachments",
        "list the attachment files of an op (e.g. att_inc_node.js, att_shader.vert), by full op name. read them with read-op-attachment, change them with write-op-attachment.",
        { "opname": z.string() },
        ({ opname }) =>
        {
            logMcp("list attachments " + opname);

            const opDoc = gui.opDocs.getOpDocByName(opname);
            if (!opDoc) return respondError("no op found with name " + opname);

            const files = opDoc.attachmentFiles || [];
            return respondText(files.length ? files.join("\n") : "op " + opname + " has no attachments");
        }
    );

    server.tool(
        "read-op-attachment",
        "read the content of an op attachment file by full op name and attachment name (e.g. att_inc_node.js, the att_ prefix is optional); see list-op-attachments",
        { "opname": z.string(), "name": z.string() },
        async ({ opname, name }) =>
        {
            logMcp("read attachment " + opname + "/" + attachmentFileName(name));

            try
            {
                return respondText(await readOpAttachment(opname, name));
            }
            catch (e)
            {
                return respondError("could not read attachment: " + e.message);
            }
        }
    );

    server.tool(
        "write-op-attachment",
        "write the full content of an op attachment file (the att_ prefix is optional), creating it if the op does not have it yet. att_inc_*.js files are included into the op code, other attachments are available in the op as attachments.<name> (dots replaced by _). by default the op is re-executed afterwards so all instances in the patch use the new code; pass execute=false when writing several attachments and only execute on the last one.",
        { "opname": z.string(), "name": z.string(), "content": z.string(), "execute": z.boolean().optional() },
        async ({ opname, name, content, execute }) =>
        {
            logMcp("write attachment " + opname + "/" + attachmentFileName(name));

            try
            {
                const created = await writeOpAttachment(opname, name, content);
                if (execute !== false) await executeOp(opname);

                return respondText((created ? "created " : "saved ") + attachmentFileName(name) + (execute !== false ? ", op re-executed" : ""));
            }
            catch (e)
            {
                return respondError("could not write attachment: " + e.message);
            }
        }
    );

    server.tool(
        "delete-op-attachment",
        "delete an attachment file of an op by full op name and attachment name (the att_ prefix is optional), see list-op-attachments. by default the op is re-executed afterwards so all instances in the patch use the code without it; pass execute=false when deleting several attachments and only execute on the last one.",
        { "opname": z.string(), "name": z.string(), "execute": z.boolean().optional() },
        async ({ opname, name, execute }) =>
        {
            const fileName = attachmentFileName(name);
            logMcp("delete attachment " + opname + "/" + fileName);

            try
            {
                const opDoc = getOpDocOrThrow(opname);
                if (opDoc.attachmentFiles && !opDoc.attachmentFiles.includes(fileName)) return respondError(opname + " has no attachment " + fileName + ", see list-op-attachments");

                await withTimeout(talkerSend("opAttachmentDelete", { "opname": opDoc.id, "name": fileName }), 10000, "opAttachmentDelete");
                if (opDoc.attachmentFiles) opDoc.attachmentFiles.splice(opDoc.attachmentFiles.indexOf(fileName), 1);
                gui.emitEvent("refreshManageOp", opDoc.name);
                if (execute !== false) await executeOp(opname);

                return respondText("deleted " + fileName + (execute !== false ? ", op re-executed" : ""));
            }
            catch (e)
            {
                return respondError("could not delete attachment: " + e.message);
            }
        }
    );

    server.tool(
        "read-op-dependency",
        "read the content of a local dependency file of an op (e.g. ./lib.js from the op's dependencies, see get-op-docs). fromLine/toLine limit it to a range of lines, find only lists the lines containing that text.",
        { "opname": z.string(), "name": z.string(), "fromLine": z.number().optional(), "toLine": z.number().optional(), "find": z.string().optional() },
        async ({ opname, name, fromLine, toLine, find }) =>
        {
            logMcp("read dependency " + opname + "/" + name);

            try
            {
                const lines = (await readOpDependency(opname, name)).split("\n");
                const from = Math.max(1, fromLine || 1);
                const to = Math.min(lines.length, toLine || lines.length);

                let text = lines.length + " lines\n";
                for (let i = from; i <= to; i++)
                {
                    if (find && lines[i - 1].indexOf(find) == -1) continue;
                    text += i + "\t" + lines[i - 1] + "\n";
                }
                return respondText(text);
            }
            catch (e)
            {
                return respondError("could not read dependency: " + e.message);
            }
        }
    );

    server.tool(
        "write-op-dependency",
        "write the full content of a local dependency file of an op (name like lib.js, stored next to the op code) and add it to the op's dependencies if it is not listed yet. type is commonjs (default, loaded as a script) or module (es module, then export names the global it is made available as). the op is re-executed afterwards; an already loaded library may need an editor reload to pick up changed code.",
        { "opname": z.string(), "name": z.string(), "content": z.string(), "type": z.enum(["commonjs", "module"]).optional(), "export": z.string().optional(), "execute": z.boolean().optional() },
        async ({ opname, name, content, type, "export": exportName, execute }) =>
        {
            logMcp("write dependency " + opname + "/" + name);

            try
            {
                const added = await writeOpDependency(opname, name, content, type || "commonjs", exportName);
                if (execute !== false) await executeOp(opname);

                return respondText("saved " + dependencySrc(name) + (added ? ", added to dependencies" : "") + (execute !== false ? ", op re-executed" : ""));
            }
            catch (e)
            {
                return respondError("could not write dependency: " + e.message);
            }
        }
    );

    server.tool(
        "list-op-dependencies",
        "list the dependencies of an op (src, type, export) and the dependency types this platform supports",
        { "opname": z.string() },
        async ({ opname }) =>
        {
            logMcp("list dependencies " + opname);

            try
            {
                const opDoc = getOpDocOrThrow(opname);
                return respondText(JSON.stringify({ "dependencies": opDoc.dependencies || [], "supportedTypes": CABLES.platform.getSupportedOpDependencyTypes() }, null, 1));
            }
            catch (e)
            {
                return respondError("could not list dependencies: " + e.message);
            }
        }
    );

    server.tool(
        "add-op-dependency",
        "add a dependency to an op, or change type/export of an existing one with the same src. src is a url (lib/commonjs/module), a local file like ./lib.js (see write-op-dependency), an npm package name like three@0.160.0 (npm), a corelib name (corelib) or an op name (op). export names the global an es module (type module) is made available as. the dependencies are loaded and the op is re-executed afterwards.",
        { "opname": z.string(), "src": z.string(), "type": z.string(), "export": z.string().optional(), "execute": z.boolean().optional() },
        async ({ opname, src, type, "export": exportName, execute }) =>
        {
            logMcp("add dependency " + opname + " " + src);

            try
            {
                const opDoc = getOpDocOrThrow(opname);
                const supportedTypes = CABLES.platform.getSupportedOpDependencyTypes();
                if (!supportedTypes.includes(type)) return respondError("unsupported dependency type " + type + ", use one of: " + supportedTypes.join(", "));

                const existing = findOpDependency(opDoc, src);
                if (existing)
                {
                    if (existing.type == type && (existing.export || "") == (exportName || "")) return respondText(src + " is already a " + type + " dependency of " + opname);
                    await removeOpDependency(opDoc, existing);
                }

                await addOpDependency(opDoc, src, type, exportName);
                if (execute !== false) await executeOp(opname);

                return respondText((existing ? "changed " : "added ") + type + " dependency " + src + (execute !== false ? ", op re-executed" : ""));
            }
            catch (e)
            {
                return respondError("could not add dependency: " + e.message);
            }
        }
    );

    server.tool(
        "remove-op-dependency",
        "remove a dependency from an op by its src (see list-op-dependencies). a local dependency file stays next to the op code. the op is re-executed afterwards.",
        { "opname": z.string(), "src": z.string(), "execute": z.boolean().optional() },
        async ({ opname, src, execute }) =>
        {
            logMcp("remove dependency " + opname + " " + src);

            try
            {
                const opDoc = getOpDocOrThrow(opname);
                const existing = findOpDependency(opDoc, src);
                if (!existing) return respondError(opname + " has no dependency " + src + ", see list-op-dependencies");

                await removeOpDependency(opDoc, existing);
                if (execute !== false) await executeOp(opname);

                return respondText("removed " + existing.type + " dependency " + src + (execute !== false ? ", op re-executed" : ""));
            }
            catch (e)
            {
                return respondError("could not remove dependency: " + e.message);
            }
        }
    );

}

const CHANGELOG_TYPES = ["new op", "feature", "improvement", "bugfix", "deprecation"];
const CHANGELOG_PREVIEW_LINES = 3;
const CHANGELOG_MAX_ENTRIES = 100000;

async function readOpChangelog(opname)
{
    const opDoc = getOpDocOrThrow(opname);
    const res = await withTimeout(talkerSend("getOpInfo", { "opName": opDoc.id, "cl": CHANGELOG_MAX_ENTRIES, "sort": "asc" }), 10000, "getOpInfo");
    return (res && res.changelog) || [];
}

function findChangelogEntry(entries, date)
{
    for (let i = 0; i < entries.length; i++)
        if (entries[i].date === date) return entries[i];
    return null;
}

function formatChangelog(entries)
{
    const lines = [];
    for (let i = 0; i < entries.length; i++)
    {
        const e = entries[i];
        let line = e.date + " " + new Date(e.date).toISOString().substring(0, 10) + " [" + (e.type || "") + "] " + e.message;
        if (e.author) line += " (" + e.author + ")";
        if (e.url) line += " " + e.url;
        lines.push(line);
    }
    return lines.join("\n");
}

function findOpDependency(opDoc, src)
{
    const deps = opDoc.dependencies || [];
    for (let i = 0; i < deps.length; i++)
        if (deps[i].src === src) return deps[i];
    return null;
}

function reloadOpDependencies(opDoc)
{
    return new Promise((resolve) =>
    {
        const timeout = setTimeout(resolve, 60000);
        gui.serverOps.loadOpDependencies(opDoc.id, () =>
        {
            clearTimeout(timeout);
            resolve();
        }, true);
    });
}

async function addOpDependency(opDoc, src, type, exportName)
{
    const dep = { "opName": opDoc.id, "src": src, "type": type };
    if (exportName) dep.export = exportName;

    await withTimeout(new Promise((resolve, reject) =>
    {
        CABLESUILOADER.talkerAPI.send("addOpDependency", dep, (err) =>
        {
            if (!err) resolve();
            else if (err.msg === "NPM_ERROR" && err.data) reject(new Error("npm: " + err.data.stderr));
            else reject(new Error(err.msg || JSON.stringify(err)));
        });
    }), 120000, "addOpDependency");

    opDoc.dependencies = opDoc.dependencies || [];
    const newDep = { "src": src, "type": type };
    if (exportName) newDep.export = exportName;
    opDoc.dependencies.push(newDep);

    await reloadOpDependencies(opDoc);
    gui.emitEvent("refreshManageOp", opDoc.name);
}

async function removeOpDependency(opDoc, dep)
{
    await withTimeout(talkerSend("removeOpDependency", { "opName": opDoc.id, "src": dep.src, "type": dep.type }), 60000, "removeOpDependency");
    opDoc.dependencies.splice(opDoc.dependencies.indexOf(dep), 1);

    await reloadOpDependencies(opDoc);
    gui.emitEvent("refreshManageOp", opDoc.name);
}

function dependencySrc(name)
{
    return name.startsWith("./") ? name : "./" + name;
}

async function readOpDependency(opname, name)
{
    const opDoc = getOpDocOrThrow(opname);
    const res = await talkerSend("getOpDependency", { "opname": opDoc.id, "name": dependencySrc(name) });
    let content = res ? res.content : undefined;
    if (content === undefined && res && res.data) content = res.data.content;
    if (content === undefined || content === null) throw new Error("no dependency file " + dependencySrc(name) + " in op " + opname);
    return content;
}

// the upload talker command turns the decoded base64 string into utf8 itself, so only strings without chars above 255 survive it,
// others are saved through the attachment path, which formats js of core ops
async function writeOpDependency(opname, name, content, type, exportName)
{
    const opDoc = getOpDocOrThrow(opname);
    const src = dependencySrc(name);
    const fileName = src.substring(2);

    if (/^[\u0000-ÿ]*$/.test(content))
    {
        await withTimeout(talkerSend("uploadFileToOp", { "opId": opDoc.id, "filename": fileName, "fileStr": "data:text/plain;base64," + btoa(content) }), 10000, "uploadFileToOp");
    }
    else
    {
        await withTimeout(talkerSend("uploadFileToOp", { "opId": opDoc.id, "filename": fileName, "fileStr": "data:text/plain;base64," + btoa(" ") }), 10000, "uploadFileToOp");
        await withTimeout(talkerSend("saveOpDependency", { "opname": opDoc.id, "name": fileName, "content": content }), 10000, "saveOpDependency");
    }

    const deps = opDoc.dependencies || [];
    for (let i = 0; i < deps.length; i++)
        if (deps[i].src === src) return false;

    const dep = { "opName": opDoc.id, "src": src, "type": type };
    if (exportName) dep.export = exportName;
    await withTimeout(talkerSend("addOpDependency", dep), 60000, "addOpDependency");
    gui.emitEvent("refreshManageOp", opDoc.name);
    return true;
}
// patch errors and the compact patch overview

// collects ui errors (op.uiAttribs.uierrors, set via setUiError in core_extend_op.js) of all ops,
// plus editor diagnostics of ports (e.g. shader compile errors with line numbers).
// level: 0 hint, 1 warning, 2 error
function getPatchErrors(minLevel, opId)
{
    const result = [];
    const ops = CABLES.patch.ops;

    for (let i = 0; i < ops.length; i++)
    {
        const o = ops[i];
        if (opId && o.id != opId) continue;

        const errors = [];
        const uiErrors = o.uiAttribs.uierrors || [];
        for (let j = 0; j < uiErrors.length; j++)
            if (uiErrors[j].level >= minLevel)
                errors.push({ "id": uiErrors[j].id, "level": uiErrors[j].level, "txt": uiErrors[j].txt });

        // diagnostics can be stale after an error was fixed, only trust them while the op still has an error
        const diagnostics = [];
        const ports = uiErrors.length ? o.portsIn.concat(o.portsOut) : [];
        for (let j = 0; j < ports.length; j++)
        {
            const diags = ports[j].uiAttribs.editorDiagnostics;
            if (!diags || !diags.length) continue;

            // diagnostics line numbers refer to the port's value (e.g. the final generated shader code)
            const codeLines = typeof ports[j].get() == "string" ? ports[j].get().split("\n") : [];
            for (let k = 0; k < diags.length; k++)
            {
                const d = { "port": ports[j].name, "line": diags[k].line, "message": diags[k].message };
                if (diags[k].line > 0 && codeLines[diags[k].line - 1] !== undefined) d.code = codeLines[diags[k].line - 1].trim();
                diagnostics.push(d);
            }
        }

        if (!errors.length && !diagnostics.length) continue;

        const entry = { "opId": o.id, "objName": o.objName, "title": o.getTitle(), "errors": errors };
        if (o.uiAttribs.subPatch && o.uiAttribs.subPatch != "0") entry.subPatch = o.uiAttribs.subPatch;
        if (diagnostics.length) entry.diagnostics = diagnostics;
        result.push(entry);
    }
    return result;
}

function linkLabel(port)
{
    return port.op.id + "." + port.name;
}

function isPlainValuePort(port)
{
    const type = port.getType();
    return type == CABLES.Port.TYPE_VALUE || type == CABLES.Port.TYPE_STRING;
}

function changedPortValues(o)
{
    const values = [];
    for (let i = 0; i < o.portsIn.length; i++)
    {
        const p = o.portsIn[i];
        if (!isPlainValuePort(p) || p.links.length > 0 || p.get() === p.defaultValue) continue;
        values.push(p.name + "=" + JSON.stringify(p.get()));
    }
    return values;
}

function patchOverviewLines(subPatch, filter, withValues)
{
    const lines = [];
    const lowerFilter = (filter || "").toLowerCase();
    const ops = CABLES.patch.ops;

    for (let i = 0; i < ops.length; i++)
    {
        const o = ops[i];
        const opSubPatch = o.uiAttribs.subPatch || "0";
        if (subPatch !== undefined && opSubPatch != subPatch) continue;
        if (lowerFilter && (o.objName + " " + o.getTitle()).toLowerCase().indexOf(lowerFilter) == -1) continue;

        let head = o.id + " " + o.objName;
        if (o.getTitle() != o.objName.split(".").pop()) head += " \"" + o.getTitle() + "\"";
        if (o.uiAttribs.extendTitle) head += " (" + o.uiAttribs.extendTitle + ")";
        if (opSubPatch != "0") head += " sub:" + opSubPatch;
        lines.push(head);

        const incoming = [];
        for (let j = 0; j < o.portsIn.length; j++)
            for (let k = 0; k < o.portsIn[j].links.length; k++)
                incoming.push(o.portsIn[j].name + ": " + linkLabel(o.portsIn[j].links[k].portOut));

        const outgoing = [];
        for (let j = 0; j < o.portsOut.length; j++)
            for (let k = 0; k < o.portsOut[j].links.length; k++)
                outgoing.push(o.portsOut[j].name + ": " + linkLabel(o.portsOut[j].links[k].portIn));

        if (incoming.length) lines.push("  <- " + incoming.join(", "));
        if (outgoing.length) lines.push("  -> " + outgoing.join(", "));

        if (withValues)
        {
            const values = changedPortValues(o);
            if (values.length) lines.push("  = " + values.join(", "));
        }
    }
    return lines;
}

// registers the tools of this file, called by buildMcpServer
function registerPatchInfoTools(server)
{
    server.tool(
        "get-patch-overview",
        "compact overview of the current patch, much smaller than cables://patch.json: one line per op with its id, full op name (objName), title and subpatch, followed by its incoming (<-) and outgoing (->) links as port: opId.port. no port values unless values=true, then only the values that differ from the op's defaults (linked ports left out). optional subPatch limits it to one subpatch, filter to ops whose name or title contains the text. use get-patch-op for all values of a single op.", { "subPatch": z.string().optional(), "filter": z.string().optional(), "values": z.boolean().optional() },
        ({ subPatch, filter, values }) =>
        {
            logMcp("patch overview" + (filter ? " \"" + filter + "\"" : ""));

            const lines = patchOverviewLines(subPatch, filter, values);
            return respondText(lines.length ? lines.join("\n") : "no ops found");
        }
    );

    server.tool(
        "get-patch-errors",
        "check the current patch for errors: lists ops that show ui errors/warnings (e.g. shader compile errors, missing links, wrong input types) with their messages, plus code diagnostics (line, message, code) where available. minLevel filters by severity: 0 hint, 1 warning, 2 error (default 1). optional opId checks a single op. use it after changing shader code or port values.", { "minLevel": z.number().optional(), "opId": z.string().optional() },
        async ({ minLevel, opId }) =>
        {
            logMcp("check patch errors" + (opId ? " of " + opLabel(opId) : ""));

            if (opId && !CABLES.patch.getOpById(opId)) return respondError("no op found with id " + opId);

            // shaders recompile while rendering, so errors of the last change only show up after the next rendered frame
            await waitForRenderedFrame();

            const errors = getPatchErrors(minLevel === undefined ? 1 : minLevel, opId);
            return respondText(errors.length ? JSON.stringify(errors, null, 1) : "no errors found");
        }
    );

    server.tool(
        "get-patch-op",
        "get one op instance from the current patch as serialized json, by its op id (see cables://patch.json for op ids): its current port values, uiAttribs, storage and outgoing links (incoming links are stored on the op they come from). this is the op as it is used in the patch, not its documentation (use get-op-docs for that) and not its source code (use cables://op/<name>).", { "opId": z.string() },
        ({ opId }) =>
        {
            logMcp("get patch op " + opLabel(opId));

            const targetOp = CABLES.patch.getOpById(opId);
            if (!targetOp) return respondError("no op found with id " + opId);

            const serialized = targetOp.getSerialized();
            if (!serialized.objName) serialized.objName = targetOp.objName;

            return respondText(JSON.stringify(serialized, null, 1));
        }
    );
}
// loading patch json from the cables server (example patches), upgrading/downgrading ops, clearing the patch

const { Buffer } = op.require("node:buffer");
const PATCH_SERVER_URL = "https://cables.gl";
const PATCH_ASSET_SERVER_URL = "https://devsandbox.cables.gl/";
const ASSETS_PATH = "/assets/";
const DOWNLOAD_MAX_REDIRECTS = 5;
const PASTE_TIMEOUT_MS = 60000;
const PASTE_GAP_X = 300;
const REPLACE_OP_TIMEOUT_MS = 15000;
const REPLACE_OP_POLL_MS = 50;

// downloads a url with node (no cors restrictions) and resolves with its content as a buffer
function downloadBuffer(url, redirectsLeft = DOWNLOAD_MAX_REDIRECTS)
{
    return new Promise((resolve, reject) =>
    {
        https.get(url, (res) =>
        {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0)
            {
                res.resume();
                resolve(downloadBuffer(new URL(res.headers.location, url).href, redirectsLeft - 1));
                return;
            }
            if (res.statusCode != 200)
            {
                res.resume();
                reject(new Error("download failed: " + res.statusCode + " " + url));
                return;
            }
            const chunks = [];
            res.on("data", (chunk) => { chunks.push(chunk); });
            res.on("end", () => { resolve(Buffer.concat(chunks)); });
            res.on("error", reject);
        }).on("error", reject);
    });
}

// accepts a patch id/short id or a patch url like https://cables.gl/p/<id> or /edit/<id>
function parsePatchId(str)
{
    const match = str.match(/\/(?:p|edit|view|api\/project)\/([^/?#]+)/);
    if (match) return match[1];
    return str.trim();
}

// points all file/url ports of a patch at the asset server (/assets/... and assets/... become <assetServer>/assets/...), so its files load without being downloaded first. returns the number of rewritten port values
function rewritePatchAssetUrls(project, assetServer)
{
    const prefix = assetServer.endsWith("/") ? assetServer : assetServer + "/";
    let count = 0;

    for (let i = 0; i < project.ops.length; i++)
    {
        const portsIn = project.ops[i].portsIn || [];
        for (let j = 0; j < portsIn.length; j++)
        {
            const value = portsIn[j].value;
            if (typeof value != "string") continue;

            let path = null;
            if (value.startsWith(ASSETS_PATH)) path = value.substring(1);
            else if (value.startsWith(ASSETS_PATH.substring(1))) path = value;
            if (path === null) continue;

            portsIn[j].value = prefix + path;
            count++;
        }
    }
    return count;
}

// adds the ops of a serialized patch to the current subpatch the same way pasting does: loads op dependencies, gives the ops new ids, adds one undo step
function pasteProject(project, x, y)
{
    return new Promise((resolve) =>
    {
        const str = JSON.stringify(project);
        const pasteEvent = {
            "clipboardData": { "types": ["text/plain"], "getData": () => str },
            "preventDefault": () => {}
        };
        gui.patchView.clipboardPaste(pasteEvent, gui.patchView.getCurrentSubPatch(), x, y, (ops) => { resolve(ops || []); });
    });
}

// the example patch id of an op, or of its newest older version that has one
function findExamplePatch(opDoc)
{
    if (opDoc.exampleProjectId) return { "opName": opDoc.name, "patchId": opDoc.exampleProjectId };

    const versions = opDoc.versions || [];
    let index = -1;
    for (let i = 0; i < versions.length; i++)
        if (versions[i].name == opDoc.name) index = i;

    for (let i = index - 1; i >= 0; i--)
    {
        const olderDoc = gui.opDocs.getOpDocByName(versions[i].name);
        if (olderDoc && olderDoc.exampleProjectId) return { "opName": olderDoc.name, "patchId": olderDoc.exampleProjectId };
    }
    return null;
}

// downloads a patch json from the server and adds its ops to the current subpatch, returns the tool response
async function loadPatchJson(patchId, { clear, x, y, server, assetServer }, note)
{
    const url = (server || PATCH_SERVER_URL) + "/api/project/" + encodeURIComponent(patchId) + "/patch.json";

    let patch;
    try
    {
        patch = JSON.parse((await downloadBuffer(url)).toString("utf-8"));
    }
    catch (e)
    {
        return respondError("could not load patch " + patchId + " from " + url + ": " + e.message);
    }
    if (!patch || !patch.ops) return respondError("no ops in patch " + patchId + " (" + url + ")");

    const numAssetUrls = rewritePatchAssetUrls(patch, assetServer || PATCH_ASSET_SERVER_URL);

    let numDeleted = 0;
    if (clear) numDeleted = clearPatchKeepMcp();

    const pos = freePastePosition();
    const numOps = patch.ops.length;
    const pastedOps = await withTimeout(pasteProject({ "ops": patch.ops }, x === undefined ? pos.x : x, y === undefined ? pos.y : y), PASTE_TIMEOUT_MS, "paste");

    const lines = ["loaded \"" + patch.name + "\" (" + patchId + "): added " + pastedOps.length + " of " + numOps + " ops"];
    if (note) lines.push(note);
    if (pastedOps.length < numOps) lines.push((numOps - pastedOps.length) + " ops are not available locally and were left out");
    if (numDeleted) lines.push("deleted " + numDeleted + " ops before");
    if (numAssetUrls) lines.push("pointed " + numAssetUrls + " file ports at " + (assetServer || PATCH_ASSET_SERVER_URL));
    return respondText(lines.join("\n"));
}

// the newest version of an outdated op, null when it is the newest
function getNewestVersionName(o)
{
    const opDoc = gui.opDocs.getOpDocById(o.opId);
    if (opDoc && opDoc.oldVersion && opDoc.newestVersion && opDoc.newestVersion.name) return opDoc.newestVersion.name;
    return null;
}

// the version before an op, null when it is the first one
function getPreviousVersionName(o)
{
    const opDoc = gui.opDocs.getOpDocByName(o.objName);
    if (!opDoc || !opDoc.versions) return null;

    let previous = null;
    for (let i = 0; i < opDoc.versions.length; i++)
    {
        if (opDoc.versions[i].name == o.objName) return previous;
        previous = opDoc.versions[i].name;
    }
    return null;
}

// replaces an op with another version like the upgrade/downgrade commands do: copies port values, links and position.
// resolves with the new op and the names of linked ports the new version does not have (their links are lost)
function replaceOpVersion(o, newName)
{
    const linkedPorts = [];
    const ports = o.portsIn.concat(o.portsOut);
    for (let i = 0; i < ports.length; i++)
        if (ports[i].links.length) linkedPorts.push(ports[i].name);

    const before = new Set();
    for (let i = 0; i < CABLES.patch.ops.length; i++) before.add(CABLES.patch.ops[i].id);

    const oldId = o.id;
    gui.patchView.replaceOp(oldId, newName);

    // replaceOp only calls back after switching subpatches, so wait until the old op is gone and the new one is there
    return new Promise((resolve) =>
    {
        const check = () =>
        {
            let newOp = null;
            for (let i = 0; i < CABLES.patch.ops.length; i++)
                if (!before.has(CABLES.patch.ops[i].id) && CABLES.patch.ops[i].objName == newName) newOp = CABLES.patch.ops[i];

            if (!newOp || CABLES.patch.getOpById(oldId))
            {
                setTimeout(check, REPLACE_OP_POLL_MS);
                return;
            }

            const lostLinks = [];
            for (let i = 0; i < linkedPorts.length; i++)
                if (!newOp.getPort(linkedPorts[i])) lostLinks.push(linkedPorts[i]);

            resolve({ "newOp": newOp, "lostLinks": lostLinks });
        };
        check();
    });
}

// upgrades/downgrades ops one after another, getTargetName returns the version to replace an op with, or null to skip it
async function replaceOpVersions(opIds, getTargetName, skipReason, action)
{
    const lines = [];
    for (let i = 0; i < opIds.length; i++)
    {
        const o = CABLES.patch.getOpById(opIds[i]);
        if (!o)
        {
            lines.push(opIds[i] + ": no op found with this id");
            continue;
        }

        const targetName = getTargetName(o);
        if (!targetName)
        {
            lines.push(opIds[i] + " " + o.objName + ": " + skipReason);
            continue;
        }

        logMcp(action + " to " + targetName);
        try
        {
            const result = await withTimeout(replaceOpVersion(o, targetName), REPLACE_OP_TIMEOUT_MS, "replace op");
            let line = opIds[i] + " " + o.objName + " -> " + targetName + (result.newOp ? ", new id " + result.newOp.id : ", new op not found");
            if (result.lostLinks.length) line += ", lost links of ports missing in the new version: " + result.lostLinks.join(", ");
            lines.push(line);
        }
        catch (e)
        {
            lines.push(opIds[i] + " " + o.objName + ": could not replace: " + e.message);
        }
    }
    return lines.join("\n");
}

// deletes all ops except this mcp server op and the ops linked to it
function clearPatchKeepMcp()
{
    const keep = new Set([op.id]);
    for (let i = 0; i < op.portsOut.length; i++)
        for (let j = 0; j < op.portsOut[i].links.length; j++) keep.add(op.portsOut[i].links[j].getOtherPort(op.portsOut[i]).op.id);

    const ids = [];
    for (let i = 0; i < CABLES.patch.ops.length; i++)
        if (!keep.has(CABLES.patch.ops[i].id)) ids.push(CABLES.patch.ops[i].id);

    for (let i = 0; i < ids.length; i++) CABLES.patch.deleteOp(ids[i]);
    return ids.length;
}

// patch coordinates right of all ops in the current subpatch, so pasted ops do not overlap
function freePastePosition()
{
    const sub = gui.patchView.getCurrentSubPatch();
    let maxX = null;
    let minY = null;
    for (let i = 0; i < CABLES.patch.ops.length; i++)
    {
        const o = CABLES.patch.ops[i];
        if (!o.uiAttribs.translate || o.uiAttribs.subPatch != sub) continue;
        maxX = maxX === null ? o.uiAttribs.translate.x : Math.max(maxX, o.uiAttribs.translate.x);
        minY = minY === null ? o.uiAttribs.translate.y : Math.min(minY, o.uiAttribs.translate.y);
    }
    if (maxX === null) return { "x": 0, "y": 0 };
    return { "x": maxX + PASTE_GAP_X, "y": minY };
}

// registers the tools of this file, called by buildMcpServer
function registerPatchJsonTools(server)
{
    const loadPatchParams = { "clear": z.boolean().optional(), "x": z.number().optional(), "y": z.number().optional(), "server": z.string().optional(), "assetServer": z.string().optional() };
    const loadPatchDescription = "file ports pointing at /assets/... (project and library files) are rewritten to load from https://devsandbox.cables.gl/assets/... (assetServer changes that url). clear=true deletes all ops first, except the mcp server op and the ops linked to it. x/y place the ops, by default right of the existing ops. undoable. ops that are not available locally (e.g. user or patch ops) are left out and reported.";

    server.tool(
        "load-patch-json",
        "download a public patch from the live cables server and add its ops to the current subpatch, like pasting them. project is the patch id, short id or url (https://cables.gl/p/<id>). " + loadPatchDescription, { "project": z.string(), ...loadPatchParams },
        async (params) =>
        {
            const patchId = parsePatchId(params.project);
            logMcp("load patch json " + patchId);
            return loadPatchJson(patchId, params, "");
        }
    );

    server.tool(
        "load-example-patch",
        "load the example patch of an op by its full op name (e.g. Ops.Gl.Texture_v3) from the live cables server and add its ops to the current subpatch, like pasting them. if the op has no example patch, the example of its newest older version that has one is used. " + loadPatchDescription, { "opname": z.string(), ...loadPatchParams },
        async (params) =>
        {
            logMcp("example " + params.opname);

            const opDoc = gui.opDocs.getOpDocByName(params.opname);
            if (!opDoc) return respondError("no op found with name " + params.opname);

            const example = findExamplePatch(opDoc);
            if (!example) return respondError(params.opname + " and its older versions have no example patch");

            let note = "example patch of " + example.opName;
            if (example.opName != params.opname) note += ", " + params.opname + " has no example patch of its own";
            return loadPatchJson(example.patchId, params, note);
        }
    );

    server.tool(
        "upgrade-ops",
        "replace ops with the newest version of their op, the same as the editor's \"Upgrade selected ops\" command: port values, links and position are copied, the op gets a new id. opIds are op ids in the current patch, all=true upgrades every outdated op in the patch instead. ops that are already the newest version are skipped. reports links that are lost because the new version does not have that port.", { "opIds": z.array(z.string()).optional(), "all": z.boolean().optional() },
        async ({ opIds, all }) =>
        {
            let ids = opIds || [];
            if (all)
            {
                ids = [];
                for (let i = 0; i < CABLES.patch.ops.length; i++)
                    if (getNewestVersionName(CABLES.patch.ops[i])) ids.push(CABLES.patch.ops[i].id);
            }
            if (!ids.length) return respondText(all ? "no outdated ops in the patch" : "pass opIds or all=true");

            return respondText(await replaceOpVersions(ids, getNewestVersionName, "already the newest version", "upgrade"));
        }
    );

    server.tool(
        "downgrade-ops",
        "replace ops with the previous version of their op (e.g. Ops.Gl.Texture_v3 -> Ops.Gl.Texture_v2), the same as the editor's \"Downgrade selected op\" command: port values, links and position are copied, the op gets a new id. ops without a previous version are skipped. reports links that are lost because the old version does not have that port.", { "opIds": z.array(z.string()) },
        async ({ opIds }) =>
        {
            return respondText(await replaceOpVersions(opIds, getPreviousVersionName, "has no previous version", "downgrade"));
        }
    );

    server.tool(
        "clear-patch",
        "delete all ops of the patch (in all subpatches) except this mcp server op and the ops linked to it, e.g. its logger. returns the number of deleted ops.", {},
        () =>
        {
            logMcp("clear patch");
            return respondText("deleted " + clearPatchKeepMcp() + " ops");
        }
    );
}
// scrolling/zooming the patch field

const PATCHFIELD_FRAME_TIMEOUT_MS = 3000;
const PATCHFIELD_FIT_PADDING = 1.1;
const PATCHFIELD_FIT_MIN_SIZE = 250;

// size of the patch field in css pixels, the unit of screen coordinates in the viewbox
function patchFieldSize()
{
    const canvas = gui.patchView.patchRenderer.cgl.canvas;
    return { "w": canvas.clientWidth, "h": canvas.clientHeight };
}

// the ops of the subpatch currently shown in the patch field
function visiblePatchOps()
{
    const sub = gui.patchView.getCurrentSubPatch();
    return CABLES.patch.ops.filter((o) => (o.uiAttribs.subPatch || 0) == sub && !o.uiAttribs.hidden);
}

// viewbox zoom is half the visible width in patch units; scroll y is stored scaled by the aspect ratio
function setPatchView(x, y, zoom)
{
    const viewBox = gui.patchView.patchRenderer.viewBox;
    const size = patchFieldSize();

    if (zoom) viewBox.animateZoom(zoom);
    // as user interaction, otherwise the view is shifted to the part of the field not covered by panels, and x/y would not end up in the center
    if (x !== undefined && y !== undefined) viewBox.animateScrollTo(x, y * size.w / size.h, undefined, true);
}

function fitPatchView(ops)
{
    const bounds = gui.patchView.getOpBounds(ops);
    const size = patchFieldSize();

    const w = Math.max(bounds.size[0], PATCHFIELD_FIT_MIN_SIZE);
    const h = Math.max(bounds.size[1], PATCHFIELD_FIT_MIN_SIZE);
    const zoom = Math.max(w, h * size.w / size.h) / 2 * PATCHFIELD_FIT_PADDING;

    setPatchView(bounds.center[0], bounds.center[1], zoom);
}

// the visible area of the patch field in patch coordinates, as used by op positions (move-op / uiAttribs.translate)
function patchViewInfo()
{
    const glPatch = gui.patchView.patchRenderer;
    const size = patchFieldSize();
    const topLeft = glPatch.screenToPatchCoord(0, 0);
    const bottomRight = glPatch.screenToPatchCoord(size.w, size.h);
    const round = (v) => Math.round(v);

    return {
        "zoom": round(glPatch.viewBox.zoom),
        "subPatch": gui.patchView.getCurrentSubPatch(),
        "visible": { "x1": round(topLeft[0]), "y1": round(topLeft[1]), "x2": round(bottomRight[0]), "y2": round(bottomRight[1]) },
        "center": { "x": round((topLeft[0] + bottomRight[0]) / 2), "y": round((topLeft[1] + bottomRight[1]) / 2) },
        "fieldSize": size
    };
}

// registers the tools of this file, called by buildMcpServer
function registerPatchViewTools(server)
{
    server.tool(
        "patch-view",
        "scroll/zoom the patch field (the editor's op graph, not the rendering canvas). fit=true zooms to show all ops of the current subpatch, opIds fits the view to those ops, x/y center the view on a patch coordinate (the same coordinates as op positions), zoom is half the visible width in patch units (bigger = further out). without arguments it only reports the current view. returns the visible area in patch coordinates. take a look with patch-field-screenshot.", { "fit": z.boolean().optional(), "opIds": z.array(z.string()).optional(), "x": z.number().optional(), "y": z.number().optional(), "zoom": z.number().optional() },
        async ({ fit, opIds, x, y, zoom }) =>
        {
            logMcp("patch view");

            if (opIds)
            {
                const ops = opIds.map((opId) => CABLES.patch.getOpById(opId));
                const missing = opIds.filter((opId, i) => !ops[i]);
                if (missing.length) return respondError("no op found with id " + missing.join(", "));
                fitPatchView(ops);
            }
            else if (fit)
            {
                const ops = visiblePatchOps();
                if (!ops.length) return respondError("no ops in the current subpatch");
                fitPatchView(ops);
            }
            else if ((x === undefined) != (y === undefined)) return respondError("pass both x and y");
            else setPatchView(x, y, zoom);

            // view changes are animated, report the view once they are done
            await new Promise((resolve) => { setTimeout(resolve, PATCHFIELD_VIEW_ANIM_MS); });
            return respondText(JSON.stringify(patchViewInfo()));
        }
    );

    server.tool(
        "focus-op",
        "scroll/zoom the patch editor view to center on an op and open its param panel, so the person looking at the editor can see it. does not affect rendering.", { "opId": z.string() },
        ({ opId }) =>
        {
            logMcp("focus " + opLabel(opId));

            const targetOp = CABLES.patch.getOpById(opId);
            if (!targetOp) return respondError("no op found with id " + opId);

            if (!CABLES.UI || !gui.patchView || !gui.patchView.patchRenderer || !gui.patchView.patchRenderer.focusOp) return respondError("no patch editor UI available to focus on");

            gui.patchView.patchRenderer.focusOp(opId);

            return respondText("focused " + opId + " (" + targetOp.objName + ") in the patch editor");
        }
    );

    server.tool(
        "select-op",
        "select ops in the patch editor, like clicking them. commands from run-command act on the selected ops. opIds is a list of op ids, add true keeps the current selection, otherwise it is cleared first.", { "opIds": z.array(z.string()), "add": z.boolean().optional() },
        ({ opIds, add }) =>
        {
            logMcp("select " + opIds.map((opId) => { return opLabel(opId); }).join(", "));

            if (!CABLES.UI || !gui.patchView) return respondError("no patch editor UI available to select in");

            const missing = opIds.filter((opId) => { return !CABLES.patch.getOpById(opId); });
            if (missing.length > 0) return respondError("no op found with id " + missing.join(", "));

            if (!add) gui.patchView.unselectAllOps();
            opIds.forEach((opId) => { gui.patchView.selectOpId(opId); });

            const selected = gui.patchView.getSelectedOps().map((selOp) => { return selOp.id + " (" + selOp.objName + ")"; });
            return respondText("selected: " + selected.join(", "));
        }
    );

    server.tool(
        "bookmark-op",
        "bookmark an op in the patch editor (like the bookmark button in its param panel) so it shows up in the bookmarks list and the command palette. bookmarked false removes the bookmark, default true. bookmarks are stored with the patch, save it afterwards.", { "opId": z.string(), "bookmarked": z.boolean().optional() },
        ({ opId, bookmarked }) =>
        {
            const wanted = bookmarked !== false;
            logMcp((wanted ? "bookmark " : "unbookmark ") + opLabel(opId));

            const targetOp = CABLES.patch.getOpById(opId);
            if (!targetOp) return respondError("no op found with id " + opId);
            if (!CABLES.UI || !gui.bookmarks) return respondError("no patch editor UI available for bookmarks");

            const isBookmarked = gui.bookmarks.hasBookmarkWithId(opId);
            if (wanted && !isBookmarked) gui.bookmarks.add(opId);
            if (!wanted && isBookmarked) gui.bookmarks.remove(opId);

            const state = gui.bookmarks.hasBookmarkWithId(opId) ? "bookmarked" : "not bookmarked";
            return respondText(opId + " (" + targetOp.objName + ") is " + state);
        }
    );

    server.tool(
        "move-op",
        "reposition an existing op in the patch editor view (does not affect rendering, purely cosmetic layout); identify the op by its id and give its new x/y editor coordinates", { "opId": z.string(), "x": z.number(), "y": z.number() },
        ({ opId, x, y }) =>
        {
            logMcp("move " + opLabel(opId) + " to " + x + "," + y);

            const targetOp = CABLES.patch.getOpById(opId);
            if (!targetOp) return respondError("no op found with id " + opId);

            const old = targetOp.uiAttribs.translate || { "x": 0, "y": 0 };
            const oldX = old.x,
                oldY = old.y;
            const moveTo = (px, py) => { gui.patchView.patchRenderer.patchAPI.setOpUiAttribs(opId, "translate", { "x": px, "y": py }); };

            moveTo(x, y);
            CABLES.UI.undo.add(
            {
                "title": "Move op",
                "undo": () => { moveTo(oldX, oldY); },
                "redo": () => { moveTo(x, y); }
            });

            return respondText("moved " + opId + " to " + x + "," + y);
        }
    );
}
// screenshots of the canvas, the patch field and the timeline

// converts a png blob to base64 (without data: prefix), downscaled so its longer edge is at most maxSize
// to keep the image (and its token cost) small; maxSize 0 = keep original size
async function blobToPng(blob, maxSize)
{
    const img = await createImageBitmap(blob);
    const longEdge = Math.max(img.width, img.height);
    const scale = maxSize && longEdge > maxSize ? maxSize / longEdge : 1;

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();

    return canvas.toDataURL("image/png").split(",")[1];
}

// renders a frame and captures it right away with the renderer's own screenshot function (the same as the
// "save screenshot" command), so the canvas still holds the rendered image instead of an already cleared buffer
function grabScreenshot(maxSize)
{
    return new Promise((resolve, reject) =>
    {
        const cg = gui.canvasManager.currentContextCg() || CABLES.patch.cgl;
        if (!cg || !cg.screenShot) { reject(new Error("no rendering context with a screenshot function found")); return; }

        cg.patch.renderOneFrame();
        cg.screenShot((blob) =>
        {
            if (!blob) { reject(new Error("screenshot returned no image")); return; }
            blobToPng(blob, maxSize).then(resolve, reject);
        }, false, "image/png");
    });
}

// captures the patch field (the glpatch canvas) right after its next rendered frame, while the drawing buffer still holds the image
function grabPatchFieldScreenshot(maxSize)
{
    return new Promise((resolve, reject) =>
    {
        const cgl = gui.patchView.patchRenderer.cgl;
        const timeout = setTimeout(() =>
        {
            cgl.off(listener);
            reject(new Error("patch field did not render a frame"));
        }, PATCHFIELD_FRAME_TIMEOUT_MS);

        const listener = cgl.on("endFrame", () =>
        {
            clearTimeout(timeout);
            setTimeout(() => { cgl.off(listener); }, 0);
            cgl.screenShot((blob) =>
            {
                if (!blob) { reject(new Error("screenshot returned no image")); return; }
                blobToPng(blob, maxSize).then(resolve, reject);
            }, false, "image/png");
        });
    });
}

// captures the timeline canvas right after a frame it renders; only the gl part, the html line titles on top are not in the image
function grabTimelineScreenshot(maxSize)
{
    return new Promise((resolve, reject) =>
    {
        const glTimeline = gui.glTimeline;
        if (!glTimeline) { reject(new Error("timeline is not open, run the command \"Show timeline\" first")); return; }

        const cgl = glTimeline.cgl;
        const timeout = setTimeout(() =>
        {
            cgl.off(listener);
            reject(new Error("timeline did not render a frame"));
        }, PATCHFIELD_FRAME_TIMEOUT_MS);

        const listener = cgl.on("endFrame", () =>
        {
            clearTimeout(timeout);
            setTimeout(() => { cgl.off(listener); }, 0);
            cgl.screenShot((blob) =>
            {
                if (!blob) { reject(new Error("screenshot returned no image")); return; }
                blobToPng(blob, maxSize).then(resolve, reject);
            }, false, "image/png");
        });

        glTimeline.needsUpdateAll = "mcp screenshot";
    });
}

// registers the tools of this file, called by buildMcpServer
function registerScreenshotTools(server)
{
    server.tool(
        "screenshot",
        "take a screenshot of the patch's rendering canvas and return it as a png image; use it to check what a change looks like. maxSize limits the longer edge in pixels (default " + SCREENSHOT_DEFAULT_MAX_SIZE + ", 0 = original size); larger images cost more tokens.", { "maxSize": z.number().optional() },
        async ({ maxSize }) =>
        {
            logMcp("screenshot");

            try
            {
                const png = await grabScreenshot(maxSize ?? SCREENSHOT_DEFAULT_MAX_SIZE);
                return respond({ "content": [{ "type": "image", "data": png, "mimeType": "image/png" }] });
            }
            catch (e)
            {
                return respondError("screenshot failed: " + e.message);
            }
        }
    );

    server.tool(
        "patch-field-screenshot",
        "take a screenshot of the patch field (the editor's op graph with ops and links, not the rendering canvas) as a png image. maxSize limits the longer edge in pixels (default " + SCREENSHOT_DEFAULT_MAX_SIZE + ", 0 = original size). use patch-view to scroll/zoom first; panels on top of the patch field are not in the image.", { "maxSize": z.number().optional() },
        async ({ maxSize }) =>
        {
            logMcp("patch field screenshot");

            try
            {
                const png = await grabPatchFieldScreenshot(maxSize ?? SCREENSHOT_DEFAULT_MAX_SIZE);
                return respond({ "content": [{ "type": "image", "data": png, "mimeType": "image/png" }] });
            }
            catch (e)
            {
                return respondError("patch field screenshot failed: " + e.message);
            }
        }
    );

    server.tool(
        "timeline-screenshot",
        "take a screenshot of the timeline panel (ruler, overview, keys and curves) as a png image. only the gl canvas: the html line titles and buttons are not in the image. maxSize limits the longer edge in pixels (default " + SCREENSHOT_DEFAULT_MAX_SIZE + ", 0 = original size). the timeline has to be open (command \"Show timeline\").", { "maxSize": z.number().optional() },
        async ({ maxSize }) =>
        {
            logMcp("timeline screenshot");

            try
            {
                const png = await grabTimelineScreenshot(maxSize ?? SCREENSHOT_DEFAULT_MAX_SIZE);
                return respond({ "content": [{ "type": "image", "data": png, "mimeType": "image/png" }] });
            }
            catch (e)
            {
                return respondError("timeline screenshot failed: " + e.message);
            }
        }
    );
}
// tidy-up-ops: layout of ops in rows following their links

const CLEANUP_GRID_X = 12;
const CLEANUP_GRID_Y = 20;
const CLEANUP_GAP_X = 2 * CLEANUP_GRID_X;
const CLEANUP_GAP_Y = CLEANUP_GRID_Y;
const CLEANUP_MAX_SHIFT_STEPS = 400;
const CLEANUP_FANOUT_GAP_X = 4 * CLEANUP_GRID_X;
const CLEANUP_OP_HEIGHT = 31;
let sideChainTops = new Set();
let lastFanSlots = new Map();
let fixedRects = [];
let selectedSet = new Set();
const CLEANUP_LINK_GAP_MIN_LINKS = 2;
const CLEANUP_LINK_GAP_MAX_LINKS = 10;
const CLEANUP_LINK_GAP_MIN_OPS = 2;
const CLEANUP_LINK_GAP_MAX_OPS = 5;
const CLEANUP_SMALL_BRANCH_FACTOR = 2;
const CLEANUP_FANOUT_MIN_CHILDREN = 3;

function snapUp(v, grid)
{
    return Math.ceil(v / grid) * grid;
}

function snapNearest(v, grid)
{
    return Math.round(v / grid) * grid;
}

// incoming links of an op that come from ops in the set, in port order
function linksFromSet(op, set)
{
    const result = [];
    for (const portIn of op.portsIn)
        for (const link of portIn.links)
            if (set.has(link.portOut.op)) result.push({ "parent": link.portOut.op, "portOut": link.portOut, "portIn": portIn });
    return result;
}

// the op above: the one linked to the first linked input port
function primaryParent(op, set)
{
    const links = linksFromSet(op, set);
    return links.length ? links[0].parent : null;
}

// rows by longest link path from the ops without parents in the set, so every op is below all ops linked to its inputs.
// null if the links form a cycle, then the paths never stop growing
function layerOps(ops, set, sideChains)
{
    const parentsOf = (o) => linksFromSet(o, set).map((l) => l.parent).concat(sideChains.has(o) ? [sideChains.get(o).above] : []);
    const layer = new Map(ops.map((o) => [o, 0]));
    for (let pass = 0; pass <= ops.length; pass++)
    {
        let changed = false;
        for (const o of ops)
            for (const parent of parentsOf(o))
                if (layer.get(o) < layer.get(parent) + 1)
                {
                    layer.set(o, layer.get(parent) + 1);
                    changed = true;
                }

        if (!changed)
        {
            pullDownToChildren(ops, set, layer, sideChains);
            const layers = [];
            for (const o of ops)(layers[layer.get(o)] = layers[layer.get(o)] || []).push(o);
            return layers.filter(Boolean);
        }
    }
    return null;
}

// the distinct ops in the set linked to the outputs of op, in the order of its output links
function childOpsInSet(op, set)
{
    const children = [];
    for (const portOut of op.portsOut)
        for (const link of portOut.links)
            if (set.has(link.portIn.op) && !children.includes(link.portIn.op)) children.push(link.portIn.op);
    return children;
}

// connected ops as close as possible: every op with children moves down to the row right above its highest child
function pullDownToChildren(ops, set, layer, sideChains)
{
    const children = new Map(ops.map((o) => [o, childOpsInSet(o, set)]));
    for (const [source, sideChain] of sideChains) children.get(sideChain.above).push(source);
    for (let pass = 0; pass <= ops.length; pass++)
    {
        let changed = false;
        for (const o of ops)
        {
            if (!children.get(o).length) continue;
            const above = Math.min(...children.get(o).map((c) => layer.get(c))) - 1;
            if (layer.get(o) < above)
            {
                layer.set(o, above);
                changed = true;
            }
        }
        if (!changed) return;
    }
}

// moves rect to the nearest spot, in grid steps, where it is not too close to any placed rect. it can always move right and down,
// left and up only if allowed. returns false if there is no free spot within the search distance
function moveToNearestFreeSpot(rect, placed, allowLeft, allowUp)
{
    const startX = rect.x;
    const startY = rect.y;
    for (let distance = 0; distance <= CLEANUP_MAX_SHIFT_STEPS; distance++)
        for (let stepsY = 0; stepsY <= distance; stepsY++)
        {
            const stepsX = distance - stepsY;
            for (const dirX of stepsX ? [1, -1] : [1])
                for (const dirY of stepsY ? [1, -1] : [1])
                {
                    if ((dirX < 0 && !allowLeft) || (dirY < 0 && !allowUp)) continue;
                    rect.x = startX + dirX * stepsX * CLEANUP_GRID_X;
                    rect.y = startY + dirY * stepsY * CLEANUP_GRID_Y;
                    if (!placed.some((p) => rectsTooClose(rect, p))) return true;
                }
        }
    return false;
}

function snapDown(v, grid)
{
    return Math.floor(v / grid) * grid;
}

// side chains: a linear chain of ops starting at a source op (no parents) that feeds a not-first input of another op, the anchor
// (e.g. Timer -> CircleCoordinates -> Transform.posX). it goes between the anchor and the op above the anchor, which is placed first.
// returns a map source op -> { chain, anchor, link, above }
function findSideChains(ops, set)
{
    const sideChains = new Map();
    const inChain = new Set();
    for (const anchor of ops)
    {
        const above = primaryParent(anchor, set);
        if (!above) continue;

        for (const link of linksFromSet(anchor, set))
        {
            const last = link.parent;
            if (last == above || inChain.has(last)) continue;
            if (childOpsInSet(last, set).length != 1 && linksFromSet(last, set).length) continue;

            const chain = [last];
            for (;;)
            {
                const parents = [...new Set(linksFromSet(chain[0], set).map((l) => l.parent))];
                if (parents.length != 1 || parents[0] == above || chain.includes(parents[0]) || childOpsInSet(parents[0], set).length != 1) break;
                chain.unshift(parents[0]);
            }
            chain.forEach((o) => inChain.add(o));
            sideChains.set(chain[0], { "chain": chain, "anchor": anchor, "link": link, "above": above });
        }
    }
    return sideChains;
}

// a side chain source right below the op above its anchor, with the chain's output port above the input of the anchor it feeds,
// so the anchor moves down below the chain and no cable crosses the op above
function sideChainRect(source, sideChain, set, pos, fanSlots)
{
    const above = pos.get(sideChain.above);
    const last = sideChain.chain[sideChain.chain.length - 1];
    const chainOffset = sideChain.chain.slice(1).reduce((sum, o) => sum + childOffsetX(o, set), 0);
    const x = childX(sideChain.anchor, set, pos, fanSlots) + portCenterX(sideChain.anchor, sideChain.link.portIn) - portCenterX(last, sideChain.link.portOut) - chainOffset;
    const parentsBottom = linksFromSet(source, set).map((l) => pos.get(l.parent).y + pos.get(l.parent).h + childGap(l.parent, set));
    return opRect(source, snapNearest(x, CLEANUP_GRID_X), snapUp(Math.max(above.y + above.h + CLEANUP_GAP_Y, ...parentsBottom), CLEANUP_GRID_Y));
}

// other source ops go right above their highest child, using the positions of a first layout pass. returns a map source op -> { x, y }
function sourceHints(ops, set, firstPos, sideChains)
{
    const hints = new Map();
    for (const source of ops)
    {
        if (!selectedSet.has(source) || primaryParent(source, set) || sideChains.has(source)) continue;
        const sourceChildren = childOpsInSet(source, set);
        if (!sourceChildren.length) continue;

        const first = firstPos.get(source);
        const highestChild = Math.min(...sourceChildren.map((c) => firstPos.get(c).y));
        hints.set(source, { "x": first.x, "y": snapDown(highestChild - first.h - childGap(source, set), CLEANUP_GRID_Y) });
    }
    return hints;
}

// position of the link to child among all outgoing links of parent, so split children keep the order of the parent's ports
function outLinkIndex(parent, child)
{
    let index = 0;
    for (const portOut of parent.portsOut)
        for (const link of portOut.links)
        {
            if (link.portIn.op == child) return index;
            index++;
        }
    return index;
}

// distance to the ops below grows with the number of outgoing links: 2 links 2 op heights, up to 5 op heights at 10 links
function childGap(parent, set)
{
    const links = parent.portsOut.reduce((sum, p) => sum + p.links.filter((l) => set.has(l.portIn.op)).length, 0);
    if (links < CLEANUP_LINK_GAP_MIN_LINKS) return CLEANUP_GAP_Y;

    const t = (Math.min(links, CLEANUP_LINK_GAP_MAX_LINKS) - CLEANUP_LINK_GAP_MIN_LINKS) / (CLEANUP_LINK_GAP_MAX_LINKS - CLEANUP_LINK_GAP_MIN_LINKS);
    return (CLEANUP_LINK_GAP_MIN_OPS + t * (CLEANUP_LINK_GAP_MAX_OPS - CLEANUP_LINK_GAP_MIN_OPS)) * CLEANUP_OP_HEIGHT;
}

function rectsTooClose(a, b)
{
    return a.x < b.x + b.w + CLEANUP_GAP_X && b.x < a.x + a.w + CLEANUP_GAP_X && a.y < b.y + b.h + CLEANUP_GAP_Y && b.y < a.y + a.h + CLEANUP_GAP_Y;
}

function opRect(o, x = o.uiAttribs.translate.x, y = o.uiAttribs.translate.y)
{
    const glOp = gui.patchView.patchRenderer.getGlOp(o);
    return { "x": x, "y": y, "w": glOp.w, "h": glOp.h };
}

// right below the lowest of its parents, further below a parent it is one of many children of (fan), so the cables are visible;
// source ops at their hint, without any links at their old y, otherwise at startY
function opY(o, set, pos, startY, hints, fanSlots)
{
    const fanParent = fanSlots.has(o) ? fanSlots.get(o).parent : null;
    const links = linksFromSet(o, set);
    if (links.length) return snapUp(Math.max(...links.map((l) =>
    {
        const p = pos.get(l.parent);
        return p.y + p.h + childGap(l.parent, set);
    })), CLEANUP_GRID_Y);
    if (hints.has(o)) return hints.get(o).y;
    if (!childOpsInSet(o, set).length) return snapNearest(o.uiAttribs.translate.y, CLEANUP_GRID_Y);
    return startY;
}

// places the ops row by row: every op at the x of the op above until it splits, split children side by side in port order,
// source ops at their hint or their old x. an op in the way of another moves to the nearest free x. snapped to the grid.
// returns a map op -> { x, y, w, h }, or a string why it is not possible
function placeOps(layers, set, startY, hints, sideChains, fanRows)
{
    const placed = [...fixedRects];
    const pos = new Map();
    const fanSlots = new Map();
    lastFanSlots = fanSlots;
    const extents = new Map();
    const extentOf = (o) => subtreeExtent(o, set, sideChains, extents);

    for (const row of layers)
    {
        const desired = new Map();
        const order = new Map();
        for (const o of row)
        {
            const parent = primaryParent(o, set);
            if (!selectedSet.has(o)) desired.set(o, o.uiAttribs.translate.x);
            else if (sideChains.has(o)) desired.set(o, sideChainRect(o, sideChains.get(o), set, pos, fanSlots).x);
            else if (parent) desired.set(o, childX(o, set, pos, fanSlots));
            else desired.set(o, hints.has(o) ? hints.get(o).x : snapNearest(o.uiAttribs.translate.x, CLEANUP_GRID_X));
            order.set(o, parent ? outLinkIndex(parent, o) : 0);
        }
        row.sort((a, b) => (desired.get(a) - desired.get(b)) || (order.get(a) - order.get(b)) || (a.uiAttribs.translate.x - b.uiAttribs.translate.x));

        const lastChild = new Map();
        for (const o of row)
        {
            if (isUnconnected(o, set)) continue;
            if (!selectedSet.has(o))
            {
                pos.set(o, opRect(o));
                addFanSlots(o, pos.get(o), set, fanSlots, extentOf);
                continue;
            }
            const parent = primaryParent(o, set);
            const fanSlot = fanSlots.get(o);
            const sideChain = sideChains.get(o);
            const sibling = parent && !fanSlot && !sideChain ? lastChild.get(parent) : null;
            const rect = sideChain ? sideChainRect(o, sideChain, set, pos, fanSlots) : opRect(o, desired.get(o), opY(o, set, pos, startY, hints, fanSlots));
            if (sibling) rect.x = Math.max(rect.x, snapUp(siblingMinX(sibling, o, set, sideChains, extentOf), CLEANUP_GRID_X));
            if (fanSlot && fanRows.has(fanSlot.parent)) rect.y = Math.max(rect.y, snapUp(pos.get(fanSlot.parent).y + fanRows.get(fanSlot.parent), CLEANUP_GRID_Y));

            const allowLeft = !sibling && !(fanSlot && fanSlot.index > 0);
            if (!moveToNearestFreeSpot(rect, placed, allowLeft, !parent && !sideChain)) return "no free place found for op " + o.id + " (" + o.getTitle() + ")";
            placed.push(rect);
            pos.set(o, rect);
            if (parent && !fanSlot && !sideChain) lastChild.set(parent, { "x": rect.x, "op": o });
            addFanSlots(o, rect, set, fanSlots, extentOf);
        }
    }

    // unconnected ops last, at the free spot nearest to where they were, so they do not block the connected ones
    for (const o of layers.flat().filter((op) => isUnconnected(op, set)))
    {
        if (!selectedSet.has(o))
        {
            pos.set(o, opRect(o));
            continue;
        }
        const rect = opRect(o, snapNearest(o.uiAttribs.translate.x, CLEANUP_GRID_X), snapNearest(o.uiAttribs.translate.y, CLEANUP_GRID_Y));
        if (!moveToNearestFreeSpot(rect, placed, true, true)) return "no free place found for op " + o.id + " (" + o.getTitle() + ")";
        placed.push(rect);
        pos.set(o, rect);
    }
    return pos;
}

function isUnconnected(o, set)
{
    return !linksFromSet(o, set).length && !childOpsInSet(o, set).length;
}

function portCenterX(op, port)
{
    return op.getPortPosX(port.name, null, true) || 0;
}

// x below the op above: in a fan slot if it is one of many children of one output port, at the same x if it is linked by its first input port,
// otherwise with its input port right below the output port, so the cable is straight
function childX(o, set, pos, fanSlots)
{
    if (fanSlots.has(o)) return fanSlots.get(o).x;
    return snapNearest(pos.get(primaryParent(o, set)).x + childOffsetX(o, set), CLEANUP_GRID_X);
}

// the children of op that hang below it (op is the op above them), per output port in link order, each child only once
function childrenByPort(op, set)
{
    const seen = new Set();
    return op.portsOut.map((portOut) => (
    {
        "portOut": portOut,
        "children": portOut.links.map((l) => l.portIn.op).filter((c) =>
        {
            if (seen.has(c) || !set.has(c) || primaryParent(c, set) != op || sideChainTops.has(c)) return false;
            seen.add(c);
            return true;
        })
    }));
}

// x of a child relative to the op above it: the same x if linked by its first input port, otherwise its input port below the output port
function childOffsetX(child, set)
{
    const link = linksFromSet(child, set)[0];
    return portCenterX(link.parent, link.portOut) - portCenterX(child, link.portIn);
}

// the horizontal room an op and everything hanging below it need (side chains, fans, children side by side),
// relative to its x and laid out like placeOps does, so neighbouring columns do not run into each other. returns { left, right }
function subtreeExtent(o, set, sideChains, memo)
{
    if (memo.has(o)) return memo.get(o);
    const ext = { "left": 0, "right": opRect(o).w };
    memo.set(o, ext);

    for (const sideChain of sideChains.values())
    {
        if (sideChain.anchor != o) continue;
        const last = sideChain.chain[sideChain.chain.length - 1];
        const x = portCenterX(o, sideChain.link.portIn) - portCenterX(last, sideChain.link.portOut);
        ext.left = Math.min(ext.left, x);
        ext.right = Math.max(ext.right, x + Math.max(...sideChain.chain.map((c) => opRect(c).w)));
    }

    let prev = null;
    for (const { portOut, children } of childrenByPort(o, set))
    {
        if (children.length >= CLEANUP_FANOUT_MIN_CHILDREN)
        {
            const total = children.reduce((sum, c) => sum + extentWidth(subtreeExtent(c, set, sideChains, memo)), 0) + (children.length - 1) * CLEANUP_FANOUT_GAP_X;
            const start = portCenterX(o, portOut) - total / 2;
            ext.left = Math.min(ext.left, start);
            ext.right = Math.max(ext.right, start + total);
            continue;
        }

        for (const child of children)
        {
            const childExt = subtreeExtent(child, set, sideChains, memo);
            let x = childOffsetX(child, set);
            if (prev) x = Math.max(x, siblingMinX(prev, child, set, sideChains, (c) => subtreeExtent(c, set, sideChains, memo)));
            ext.left = Math.min(ext.left, x + childExt.left);
            ext.right = Math.max(ext.right, x + childExt.right);
            prev = { "x": x, "op": child };
        }
    }
    return ext;
}

function extentWidth(ext)
{
    return ext.right - ext.left;
}

// number of ops in the branch below an op, including its side chains
function subtreeSize(o, set, sideChains)
{
    let size = 1;
    for (const sideChain of sideChains.values())
        if (sideChain.anchor == o) size += sideChain.chain.length;
    for (const { children } of childrenByPort(o, set))
        for (const c of children) size += subtreeSize(c, set, sideChains);
    return size;
}

// leftmost x of a child next to its previous sibling prev { x, op }: next to the previous sibling's whole branch,
// but a much smaller branch goes right next to the previous sibling op, so it stays close to its parent
function siblingMinX(prev, o, set, sideChains, extentOf)
{
    const small = subtreeSize(o, set, sideChains) * CLEANUP_SMALL_BRANCH_FACTOR <= subtreeSize(prev.op, set, sideChains);
    const prevRight = small ? prev.x + opRect(prev.op).w : prev.x + extentOf(prev.op).right;
    return prevRight + CLEANUP_GAP_X - extentOf(o).left;
}

// many children on one output port are spread with a wider gap, so the cables are visible, and centered below that port.
// every child gets the room of its whole subtree
function addFanSlots(op, rect, set, fanSlots, extentOf)
{
    for (const { portOut, children } of childrenByPort(op, set))
    {
        if (children.length < CLEANUP_FANOUT_MIN_CHILDREN) continue;

        const extents = children.map(extentOf);
        const total = extents.reduce((sum, e) => sum + extentWidth(e), 0) + (children.length - 1) * CLEANUP_FANOUT_GAP_X;
        let x = rect.x + portCenterX(op, portOut) - total / 2;
        children.forEach((c, i) =>
        {
            fanSlots.set(c, { "x": snapNearest(x - extents[i].left, CLEANUP_GRID_X), "index": i, "parent": op });
            x += extentWidth(extents[i]) + CLEANUP_FANOUT_GAP_X;
        });
    }
}

// rows following the links with connected ops as close together as possible. other ops in the way are handled by makeRoomBelow.
// a first pass finds where the ops fed by side chains end up, the second pass puts the side chains next to them.
// returns a map op -> { x, y, w, h }, or a string why the layout is not possible
function layoutGroup(ops)
{
    const set = new Set(ops);
    let sideChains = findSideChains(ops, set);
    let layers = layerOps(ops, set, sideChains);
    if (!layers)
    {
        sideChains = new Map();
        layers = layerOps(ops, set, sideChains);
    }
    sideChainTops = new Set(sideChains.keys());
    if (!layers) return "the links between the ops form a cycle";

    const startY = snapNearest(Math.min(...ops.map((o) => o.uiAttribs.translate.y)), CLEANUP_GRID_Y);
    const firstPos = placeOps(layers, set, startY, new Map(), sideChains, new Map());
    if (typeof firstPos == "string") return firstPos;

    // all children of a fan in one row, as far below the fan op as the lowest of them was in the first pass
    const fanRows = new Map();
    for (const [child, slot] of lastFanSlots)
    {
        const dy = firstPos.get(child).y - firstPos.get(slot.parent).y;
        fanRows.set(slot.parent, Math.max(fanRows.has(slot.parent) ? fanRows.get(slot.parent) : dy, dy));
    }

    return placeOps(layers, set, startY, sourceHints(ops, set, firstPos, sideChains), sideChains, fanRows);
}

// groups of ops that are linked with each other, biggest first
function connectedGroups(ops, set)
{
    const groupOf = new Map();
    const groups = [];
    for (const start of ops)
    {
        if (groupOf.has(start)) continue;
        const group = [];
        const todo = [start];
        groupOf.set(start, group);
        while (todo.length)
        {
            const o = todo.pop();
            group.push(o);
            const linked = linksFromSet(o, set).map((l) => l.parent).concat(childOpsInSet(o, set));
            for (const other of linked)
                if (!groupOf.has(other))
                {
                    groupOf.set(other, group);
                    todo.push(other);
                }
        }
        groups.push(group);
    }
    return groups.sort((a, b) => b.length - a.length);
}

// every group of linked ops is laid out on its own, then placed as a block at the free spot nearest to where the group was,
// so unrelated groups do not push each other around
function layoutOps(ops)
{
    selectedSet = new Set(ops);
    const all = [...new Set(ops.concat(visiblePatchOps().filter((o) => o.uiAttribs.translate && gui.patchView.patchRenderer.getGlOp(o))))];
    fixedRects = all.filter((o) => !selectedSet.has(o)).map((o) => opRect(o));

    const result = new Map();
    for (const group of connectedGroups(all, new Set(all)))
    {
        if (!group.some((o) => selectedSet.has(o))) continue;

        const pos = layoutGroup(group);
        if (typeof pos == "string") return pos;

        for (const [o, p] of pos)
        {
            if (!selectedSet.has(o)) continue;
            result.set(o, p);
            fixedRects.push(p);
        }
    }
    return result;
}

// the other ops of the subpatch that the layout would touch, and all below their top, move down together until the layout is free.
// moving all of them by the same amount keeps their own layout and can not create new overlaps between them.
// returns a map op -> { x, y, w, h } of the ops to move
function makeRoomBelow(pos)
{
    const layout = [...pos.values()];
    const others = visiblePatchOps()
        .filter((o) => !pos.has(o) && o.uiAttribs.translate && gui.patchView.patchRenderer.getGlOp(o))
        .map((o) => ({ "op": o, "rect": opRect(o) }));

    const touching = others.filter((o) => layout.some((p) => rectsTooClose(o.rect, p)));
    if (!touching.length) return new Map();

    const top = Math.min(...touching.map((o) => o.rect.y));
    const below = others.filter((o) => o.rect.y >= top);

    const left = Math.min(...layout.map((p) => p.x));
    const right = Math.max(...layout.map((p) => p.x + p.w));
    const bottom = Math.max(...layout.map((p) => p.y + p.h));
    const inColumn = below.filter((o) => o.rect.x < right + CLEANUP_GAP_X && left < o.rect.x + o.rect.w + CLEANUP_GAP_X);
    const shift = snapUp(Math.max(...inColumn.map((o) => bottom + CLEANUP_GAP_Y - o.rect.y)), CLEANUP_GRID_Y);

    return new Map(below.map((o) => [o.op, { ...o.rect, "y": o.rect.y + shift }]));
}

// moves the ops to their new positions as one undo step, returns the number of moved ops
function applyOpPositions(pos)
{
    let moved = 0;
    const undoGroup = CABLES.UI.undo.startGroup();
    for (const [o, p] of pos)
    {
        if (o.uiAttribs.translate.x == p.x && o.uiAttribs.translate.y == p.y) continue;
        gui.patchView.setOpPos(o, p.x, p.y);
        moved++;
    }
    CABLES.UI.undo.endGroup(undoGroup, "Tidy up ops");
    return moved;
}

// registers the tools of this file, called by buildMcpServer
function registerTidyUpTools(server)
{
    server.tool(
        "tidy-up-ops",
        "tidy up the layout of ops: arranges them in rows following their links (every op below all ops linked to its inputs), each op at the x of the op above until the links split, split children side by side in port order. ops never overlap. unselected ops are never moved, the selected ops are placed around them. links may cross. snapped to the grid. works on the selected ops, or on opIds; all have to be in the current subpatch. undoable as one step. if no valid layout is found (link cycle, no free place) nothing is changed and the reason is returned.", { "opIds": z.array(z.string()).optional(), "dryRun": z.boolean().optional() },
        ({ opIds, dryRun }) =>
        {
            logMcp("tidy up ops");

            let ops = gui.patchView.getSelectedOps();
            if (opIds)
            {
                ops = opIds.map((opId) => CABLES.patch.getOpById(opId));
                const missing = opIds.filter((opId, i) => !ops[i]);
                if (missing.length) return respondError("no op found with id " + missing.join(", "));
            }
            if (!ops.length) ops = visiblePatchOps();

            const sub = gui.patchView.getCurrentSubPatch();
            const outside = ops.filter((o) => (o.uiAttribs.subPatch || 0) != sub || !o.uiAttribs.translate || !gui.patchView.patchRenderer.getGlOp(o));
            if (outside.length) return respondError("ops not in the current subpatch: " + outside.map((o) => o.id).join(", "));

            const pos = layoutOps(ops);
            if (typeof pos == "string") return respondError("nothing changed: " + pos);

            if (dryRun) return respondText([...pos].map(([o, p]) => o.id + " " + p.x + "," + p.y).join("\n"));

            const moved = applyOpPositions(pos);
            fitPatchView(ops);
            return respondText(JSON.stringify({ "ops": ops.length, "moved": moved, "rows": new Set([...pos.values()].map((p) => p.y)).size }));
        }
    );
}
const McpServer = op.require("@modelcontextprotocol/sdk/server/mcp.js");
const StreamableHTTPServerTransport = op.require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const http = op.require("node:http");
const https = op.require("node:https");
const { z } = op.require("zod");

const
    outStarted = op.outBoolNum("Started", false),
    outData = op.outObject("Last Request Data"),
    outLog = op.outString("Log", "");

const MCP_PORT = 3000;
const SCREENSHOT_DEFAULT_MAX_SIZE = 640;
const SELF_EXECUTE_DELAY_MS = 100;
const SEARCH_DEFAULT_LIMIT = 20;
const PATCHFIELD_VIEW_ANIM_MS = 500;
const KEYFRAME_TIME_TOLERANCE = 0.0005;
const LISTEN_RETRY_MS = 20;
const LISTEN_MAX_RETRIES = 1150;
const RELOAD_EDITOR_DELAY_MS = 300;

const CONSOLE_DEFAULT_LIMIT = 100;
const CONSOLE_LEVELS = ["verbose", "info", "warning", "error"];

const consoleEntries = [];
let devToolsSocket = null;

let currentServer = null;
buildMcpServer();

function urlName(name)
{
    return name.replace(/ /g, "_");
}

function findOpenTab(urlSafeName)
{
    for (let i = 0; i < gui.mainTabs.tabs.length; i++)
    {
        const tab = gui.mainTabs.tabs[i];
        if (tab.editor && urlName(tab.editor.options.name) === urlSafeName) return tab;
    }
    return null;
}

function listOpenTabResources()
{
    const resources = [];
    for (let i = 0; i < gui.mainTabs.tabs.length; i++)
    {
        const tab = gui.mainTabs.tabs[i];
        if (tab.editor)
            resources.push(
            {
                "uri": "mcpfile:///" + urlName(tab.editor.options.name),
                "name": tab.editor.options.name,
                "title": tab.editor.options.title,
                "mimeType": "text/plain"
            });
    }
    return resources;
}

// sends a talkerAPI command and resolves with its result
function talkerSend(cmd, data)
{
    return new Promise((resolve, reject) =>
    {
        CABLESUILOADER.talkerAPI.send(cmd, data, (err, rslt) =>
        {
            if (err) reject(new Error(err.msg || JSON.stringify(err)));
            else resolve(rslt);
        });
    });
}

// downloads a url in the editor and resolves with its content as a data url
async function urlToDataUrl(url)
{
    const response = await fetch(url);
    if (!response.ok) throw new Error("download failed: " + response.status + " " + response.statusText);

    const blob = await response.blob();
    return new Promise((resolve, reject) =>
    {
        const reader = new FileReader();
        reader.onload = () => { resolve(reader.result); };
        reader.onerror = () => { reject(reader.error); };
        reader.readAsDataURL(blob);
    });
}

// rejects when a promise does not settle in time, so tools report which step hung instead of blocking
function withTimeout(promise, ms, step)
{
    return Promise.race([promise, new Promise((resolve, reject) => { setTimeout(() => { reject(new Error("timeout in step: " + step)); }, ms); })]);
}

outLog.changeAlways = true;

function logMcp(_log)
{
    outLog.set(_log);
}

// the log port starts with this line instead of "", relinking after an op reload copies the current value to the logger
logMcp("mcp server starting");

// readable name of an op for the log, e.g. "Rectangle" instead of its id
function opLabel(opId)
{
    const o = CABLES.patch.getOpById(opId);
    return o ? o.getTitle() : "unknown op " + opId;
}

// every tool/resource result goes through here, so the op's "Last Request Data" output shows it
function respond(data)
{
    outData.setRef({ "data": data });
    return data;
}

function respondText(text)
{
    return respond({ "content": [{ "type": "text", "text": text }] });
}

function respondError(text)
{
    return respond({ "content": [{ "type": "text", "text": text }], "isError": true });
}

function uriLabel(uri)
{
    return String(uri).replace("mcpfile:///", "").replace("cables://opdoc/", "").replace("cables://op/", "");
}

// sets a port value the same way the param panel does: undoable, synced and marked unsaved
function setPortValueUndoable(opId, portName, value)
{
    const apply = (v) =>
    {
        const o = CABLES.patch.getOpById(opId);
        if (!o) return;
        const p = o.getPort(portName);
        if (!p) return;
        p.set(v);
        gui.emitEvent("portValueEdited", o, p, v);
        gui.savedState.setUnSaved("mcpSetPortValue", o.getSubPatch());
        if (gui.patchView.isCurrentOp(o)) o.refreshParams();
    };

    const oldValue = CABLES.patch.getOpById(opId).getPort(portName).get();
    apply(value);

    if (oldValue !== value)
        CABLES.UI.undo.add(
        {
            "title": "Value change " + portName,
            "context": { "portname": portName },
            "undo": () => { apply(oldValue); },
            "redo": () => { apply(value); }
        });
}

// sets an op comment the same way the param panel's comment field does: an empty comment removes it, undoable and marked unsaved
function setOpCommentUndoable(opId, comment)
{
    const apply = (c) =>
    {
        const o = CABLES.patch.getOpById(opId);
        if (!o) return;
        o.uiAttr({ "comment": c || null });
        o.patch.emitEvent("commentChanged");
        gui.savedState.setUnSaved("mcpSetOpComment", o.getSubPatch());
        if (gui.patchView.isCurrentOp(o)) o.refreshParams();
    };

    const oldComment = CABLES.patch.getOpById(opId).uiAttribs.comment || "";
    apply(comment);

    if (oldComment !== comment)
        CABLES.UI.undo.add(
        {
            "title": "Op comment",
            "undo": () => { apply(oldComment); },
            "redo": () => { apply(comment); }
        });
}

// adds an op via the patch view (loads op dependencies, current subpatch) and registers undo/redo
function addOpUndoable(objName, uiAttribs)
{
    return new Promise((resolve, reject) =>
    {
        const timeout = setTimeout(() => { reject(new Error("timed out, no such op?")); }, 10000);

        gui.patchView.addOp(objName,
        {
            "uiAttribs": uiAttribs,
            "onOpAdd": (newOp) =>
            {
                clearTimeout(timeout);
                const opId = newOp.id;
                const attribs = JSON.parse(JSON.stringify(newOp.uiAttribs));

                CABLES.UI.undo.add(
                {
                    "title": "Add op " + objName,
                    "undo": () => { CABLES.patch.deleteOp(opId); },
                    "redo": () => { CABLES.patch.addOp(objName, attribs, opId); }
                });

                resolve(newOp);
            }
        });
    });
}

// resolves after the next frame has been rendered completely, e.g. so a shader recompile
// triggered by an op reload has happened; falls back after a timeout if no frame is rendered (e.g. patch is paused)
function waitForRenderedFrame()
{
    return new Promise((resolve) =>
    {
        const cgl = CABLES.patch.cgl;
        let done = false;
        let listener = null;

        const finish = () =>
        {
            if (done) return;
            done = true;
            clearTimeout(timeout);
            if (listener) setTimeout(() => { cgl.off(listener); }, 0);
            resolve();
        };

        const timeout = setTimeout(finish, 1000);

        // next frame once callbacks run at the start of a frame, before rendering, so wait for the end of that frame
        cgl.addNextFrameOnceCallback(() =>
        {
            if (!done) listener = cgl.on("endFrame", finish);
        });
    });
}

// saves the current patch to disk/server, the same way the editor's own save
// (ctrl+s / save button) does. force=true skips the guest/unsaved-changes
// warning dialogs, since there is no user around to click through them.
function savePatch()
{
    return new Promise((resolve) =>
    {
        gui.patchView.store.saveCurrentProject(() =>
        {
            resolve();
        }, true);
    });
}

// renames the patch like the editor's patch title dialog (store.setPatchName), but returns errors instead of showing a modal
async function setPatchName(name)
{
    const res = await talkerSend("setProjectName", { "id": gui.project()._id, "name": name });
    const newName = res && res.data && res.data.name;
    if (!newName) throw new Error("server returned no name");

    gui.setProjectName(newName);
    gui.patchParamPanel.show(true);
    return newName;
}

const s = new CABLES.UI.OpSearch();
s.buildList();

gui.mainTabs.on("onTabRemoved", () => { if (currentServer && currentServer.isConnected()) currentServer.sendResourceListChanged(); });
gui.mainTabs.on("onTabAdded", () => { if (currentServer && currentServer.isConnected()) currentServer.sendResourceListChanged(); });

function buildMcpServer()
{
    const server = new McpServer.McpServer({ "name": "cables standalone mcp server", "version": "1.0.0" });
    currentServer = server;

    // real MCP resources, for clients that browse/read via resources/list + resources/read
    server.registerResource(
        "open-tab",
        new McpServer.ResourceTemplate("mcpfile:///{name}", { "list": () => ({ "resources": listOpenTabResources() }) }), { "description": "a file currently opened in the cables code editor" },
        async (uri) =>
        {
            logMcp("read file " + uriLabel(uri.href));
            const content = await readResourceContent(uri.href);
            return respond({ "contents": [{ "uri": uri.href, ...content }] });
        }
    );

    server.registerResource(
        "patch json",
        new McpServer.ResourceTemplate("cables://patch.json", { "list": undefined }), { "description": "read-only structure and data of the current patch" },
        async (uri) =>
        {
            logMcp("read patch.json");
            const content = op.patch.serialize();
            return respond({ "contents": [{ "uri": uri.href, ...content }] });
        }
    );

    server.registerResource(
        "op-source",
        new McpServer.ResourceTemplate("cables://op/{opname}", { "list": undefined }), { "description": "read-only source code of a cables op; get op names from search-ops" },
        async (uri) =>
        {
            logMcp("read op source " + uriLabel(uri.href));
            const content = await readResourceContent(uri.href);
            return respond({ "contents": [{ "uri": uri.href, ...content }] });
        }
    );

    server.registerResource(
        "op-docs",
        new McpServer.ResourceTemplate("cables://opdoc/{objName}", { "list": undefined }), { "description": "documentation of a cables op as json (summary, description, port docs, ports layout); get op names from search-ops or list-op-docs" },
        async (uri) =>
        {
            logMcp("read op docs " + uriLabel(uri.href));
            const content = await readResourceContent(uri.href);
            return respond({ "contents": [{ "uri": uri.href, ...content }] });
        }
    );

    // thin tool wrappers around the same resources, so agentic tool-only MCP clients
    // (e.g. Claude Code, which does not always auto-expose resources/list+read as tools)
    // can still browse and read them without relying on client-side resource support
    server.tool(
        "list-resources",
        "list readable resources: files currently opened in the cables editor", {},
        () =>
        {
            logMcp("list open files");
            return respond({ "content": listOpenTabResources().map((r) => ({ "type": "resource_link", ...r })) });
        }
    );

    server.tool(
        "read-resource",
        "read a resource by uri (mcpfile:///<name>, cables://op/<opname>, cables://opdoc/<opname>, or cables://patch.json)", { "uri": z.string() },
        async ({ uri }) =>
        {
            logMcp("read " + uriLabel(uri));
            const content = await readResourceContent(uri);
            return respondText(content.text);
        }
    );

    server.tool(
        "search-ops",
        "search through all available ops, best matches first, one per line as \"name: summary\". limit is the number of results (default " + SEARCH_DEFAULT_LIMIT + ", 0 = all). use get-op-docs for ports and docs, read-op for the source.", { "str": z.string(), "limit": z.number().optional() },
        ({ str, limit }) =>
        {
            logMcp("search ops \"" + str + "\"");

            // the search only matches lowercase terms
            s.search(str.toLowerCase());
            const found = s.list.filter((o) => o.score > 0).sort((a, b) => b.score - a.score);
            const maxResults = limit ?? SEARCH_DEFAULT_LIMIT;
            const lines = (maxResults ? found.slice(0, maxResults) : found).map((o) => o.name + ": " + (o.summary || ""));

            if (!lines.length) return respondText("no ops found");
            return respondText(lines.join("\n") + (lines.length < found.length ? "\n(" + lines.length + " of " + found.length + " results)" : ""));
        }
    );

    server.tool(
        "upload-file",
        "upload a file into the patch's asset folder, either downloaded by the editor from a url (the server must allow cors) or from base64 content. returns the path to use in file ports, e.g. the File port of Ops.Gl.Texture_v3.", { "filename": z.string(), "url": z.string().optional(), "base64": z.string().optional() },
        async ({ filename, url, base64 }) =>
        {
            logMcp("upload file " + filename);

            if (!url && !base64) return respondError("pass either url or base64");

            try
            {
                let fileStr = "data:application/octet-stream;base64," + base64;
                if (url) fileStr = await urlToDataUrl(url);

                const result = await talkerSend("fileUploadStr", { "fileStr": fileStr, "filename": filename });
                const savedName = (result && result.filename) || filename;

                return respondText("uploaded " + savedName + ", use it in file ports as ./" + savedName);
            }
            catch (e)
            {
                return respondError("could not upload file: " + e.message);
            }
        }
    );

    server.tool(
        "set-port-value",
        "set the value of a port on an op in the current patch; identify the op by its id and the port by its name (see get-patch / cables://patch.json for op ids and port names)", { "opId": z.string(), "portName": z.string(), "value": z.any() },
        ({ opId, portName, value }) =>
        {
            logMcp("set " + opLabel(opId) + "." + portName + " = " + String(JSON.stringify(value)).substring(0, 60));

            const targetOp = op.patch.getOpById(opId);
            if (!targetOp) return respondText("no op found with id " + opId);

            const port = targetOp.getPort(portName);
            if (!port) return respondText("no port named \"" + portName + "\" on op " + opId);

            setPortValueUndoable(opId, portName, value);

            return respondText("set " + opId + "." + portName + " = " + JSON.stringify(value));
        }
    );

    server.tool(
        "trigger-port",
        "trigger/execute a trigger-type port on an op directly, without needing anything connected to it; identify the op by its id and the port by its name (see cables://patch.json for op ids and port names). fails if the port is not a trigger port.", { "opId": z.string(), "portName": z.string() },
        ({ opId, portName }) =>
        {
            logMcp("trigger " + opLabel(opId) + "." + portName);

            const targetOp = CABLES.patch.getOpById(opId);
            if (!targetOp) return respondError("no op found with id " + opId);

            const port = targetOp.getPort(portName);
            if (!port) return respondError("no port named \"" + portName + "\" on op " + opId);

            if (port.getType() !== CABLES.Port.TYPE_TRIGGER) return respondError("port \"" + portName + "\" on op " + opId + " is not a trigger port");

            // .trigger() only forwards along the port's own links, which is a no-op for a
            // port that has nothing wired to it. _onTriggered() is what the cables editor's
            // own UI calls when clicking a trigger button (params_listener.js) - it fires the
            // op's onTriggered handler directly, regardless of whether anything is linked.
            port._onTriggered();

            return respondText("triggered " + opId + "." + portName);
        }
    );

    server.tool(
        "link-ports",
        "connect (link) an output port of one op to an input port of another op in the current patch; identify ops by id and ports by name (see cables://patch.json for op ids and port names)", { "opId1": z.string(), "portName1": z.string(), "opId2": z.string(), "portName2": z.string() },
        ({ opId1, portName1, opId2, portName2 }) =>
        {
            logMcp("link " + opLabel(opId1) + "." + portName1 + " -> " + opLabel(opId2) + "." + portName2);

            const op1 = CABLES.patch.getOpById(opId1);
            if (!op1) return respondError("no op found with id " + opId1);

            const op2 = CABLES.patch.getOpById(opId2);
            if (!op2) return respondError("no op found with id " + opId2);

            if (!op1.getPort(portName1)) return respondError("no port named \"" + portName1 + "\" on op " + opId1);

            if (!op2.getPort(portName2)) return respondError("no port named \"" + portName2 + "\" on op " + opId2);

            const link = CABLES.patch.link(op1, portName1, op2, portName2);

            if (!link) return respondError("could not link " + opId1 + "." + portName1 + " -> " + opId2 + "." + portName2 + " (incompatible ports?)");
            return respondText("linked " + opId1 + "." + portName1 + " -> " + opId2 + "." + portName2);
        }
    );

    server.tool(
        "unlink-ports",
        "remove an existing link between two ports (the inverse of link-ports); identify ops by id and ports by name. fails if no such link exists.", { "opId1": z.string(), "portName1": z.string(), "opId2": z.string(), "portName2": z.string() },
        ({ opId1, portName1, opId2, portName2 }) =>
        {
            logMcp("unlink " + opLabel(opId1) + "." + portName1 + " -> " + opLabel(opId2) + "." + portName2);

            const op1 = CABLES.patch.getOpById(opId1);
            const op2 = CABLES.patch.getOpById(opId2);
            if (!op1 || !op2) return respondError("no op found with id " + (!op1 ? opId1 : opId2));

            const port1 = op1.getPort(portName1);
            const port2 = op2.getPort(portName2);
            if (!port1 || !port2) return respondError("no port named \"" + (!port1 ? portName1 : portName2) + "\" on op " + (!port1 ? opId1 : opId2));

            const existing = port1.links.find((l) => l.getOtherPort(port1) === port2);
            if (!existing) return respondError("no link found between " + opId1 + "." + portName1 + " and " + opId2 + "." + portName2);

            existing.remove();

            return respondText("unlinked " + opId1 + "." + portName1 + " -> " + opId2 + "." + portName2);
        }
    );

    server.tool(
        "perf-profiler-read",
        "read the patch's perf profiler (the per-frame durations and counts the code reports with perfProfiler.setDuration/addCount, e.g. \"timeline cpu\" or \"<canvas> gpu\" from gl timer queries): per name the average, max and last value over the kept frames (default 120). optional filter only lists names containing that text.", { "filter": z.string().optional() },
        ({ filter }) =>
        {
            logMcp("perf profiler read");

            const profiler = CABLES.patch.perfProfiler;
            const summarize = (frames, key) =>
            {
                const values = frames.map((f) => f[key]).filter((v) => typeof v == "number");
                if (!values.length) return null;
                const sum = values.reduce((a, b) => a + b, 0);
                return { "avg": round3(sum / values.length), "max": round3(Math.max(...values)), "last": round3(values[values.length - 1]), "frames": values.length };
            };

            const result = { "durationsMs": {}, "counts": {} };
            for (const name in profiler.durationsFrames)
                if (!filter || name.includes(filter)) result.durationsMs[name] = summarize(profiler.durationsFrames[name], "ms");
            for (const name in profiler.countsFrames)
                if (!filter || name.includes(filter)) result.counts[name] = summarize(profiler.countsFrames[name], "num");

            return respondText(JSON.stringify(result));
        }
    );

    server.tool(
        "patch-profiler-read",
        "per-op cpu cost of the running patch (the same data as the Patch Profiler tab): starts op profiling if needed (it stays active with a small overhead until the editor reloads), waits durationMs (default 3000) and lists the most expensive ops: ms per second, peak ms of one call, triggers in the last frame, op name, title and subpatch. limit is the number of ops (default 30).", { "durationMs": z.number().optional(), "limit": z.number().optional() },
        async ({ durationMs, limit }) =>
        {
            logMcp("patch profiler read");

            const patch = gui.corePatch();
            if (!patch.profiler || !patch.profilerStartedByMcp)
            {
                patch.profile(true);
                patch.profilerStartedByMcp = true;
            }
            patch.profiler.clear();

            await new Promise((resolve) => { setTimeout(resolve, durationMs || 3000); });

            const items = patch.profiler.getItems();
            const perOp = {};
            for (const id in items)
            {
                const item = items[id];
                if (!perOp[item.opid]) perOp[item.opid] = { "msPerSecond": 0, "peakMs": 0, "triggers": 0, "ports": [] };
                const entry = perOp[item.opid];
                entry.msPerSecond += item.timePsMs || 0;
                entry.peakMs = Math.max(entry.peakMs, item.peak || 0);
                entry.triggers += item.numTriggers || 0;
                entry.ports.push(item.title);
            }

            let totalMsPerSecond = 0;
            const list = [];
            for (const opid in perOp)
            {
                const op = patch.getOpById(opid);
                const entry = perOp[opid];
                totalMsPerSecond += entry.msPerSecond;
                list.push({
                    "opId": opid,
                    "objName": op ? op.objName : "?",
                    "title": op ? op.getTitle() : "",
                    "subPatch": op ? op.uiAttribs.subPatch : "",
                    "msPerSecond": round3(entry.msPerSecond),
                    "peakMs": round3(entry.peakMs),
                    "triggers": entry.triggers
                });
            }
            list.sort((a, b) => b.msPerSecond - a.msPerSecond);

            return respondText(JSON.stringify({ "profiledOps": list.length, "totalMsPerSecond": round3(totalMsPerSecond), "ops": list.slice(0, limit || 30) }));
        }
    );

    server.tool(
        "debug-glop",
        "temporary: debug info of an op's glop (size, area size)", { "opId": z.string() },
        ({ opId }) =>
        {
            if (opId == "scripts")
            {
                const srcs = [...document.querySelectorAll("script")].map((s) => s.src).filter((s) => s);
                return (async () =>
                {
                    const out = [];
                    for (const s of srcs)
                    {
                        if (!s.includes("cables.ui")) { out.push(s); continue; }
                        const t = await (await fetch(s)).text();
                        out.push(s + " len " + t.length + " findCycleLinks " + t.includes("findCycleLinks") + " fan( " + t.includes("#fan("));
                    }
                    return respondText(out.join("\n"));
                })();
            }
            if (opId == "tidy")
            {
                gui.patchView.tidyUpOps(gui.patchView.getSelectedOps());
                const msgs = [...document.querySelectorAll(".iziToast")].map((el) => el.textContent);
                return respondText(JSON.stringify(msgs));
            }
            const o = CABLES.patch.getOpById(opId);
            if (!o) return respondError("no op " + opId);
            const g = gui.patchView.patchRenderer.getGlOp(o);
            const ra = g ? (g.resizableArea || g._resizableArea) : null;
            return respondText(JSON.stringify(
            {
                "translate": o.uiAttribs.translate,
                "hasArea": o.uiAttribs.hasArea,
                "area": o.uiAttribs.area,
                "glop": g ? { "w": g.w, "h": g.h, "hasResizableAreaGetter": "resizableArea" in g } : null,
                "resizableArea": ra ? { "w": ra.w, "h": ra.h, "_w": ra._w, "_h": ra._h } : null,
                "tidyUpOps": String(gui.patchView.tidyUpOps).substring(0, 300)
            }));
        }
    );

    server.tool(
        "set-op-comment",
        "set the comment of an op in the patch by its id, shown next to its title in the patch editor (the same as the comment field in the param panel). an empty comment removes it. undoable.", { "opId": z.string(), "comment": z.string() },
        ({ opId, comment }) =>
        {
            logMcp("comment " + opLabel(opId));

            if (!CABLES.patch.getOpById(opId)) return respondError("no op found with id " + opId);

            setOpCommentUndoable(opId, comment);
            return respondText(comment ? "comment of " + opId + " set" : "comment of " + opId + " removed");
        }
    );

    server.tool(
        "add-op",
        "add a new op to the current patch by its full op name (objName), e.g. Ops.Anim.Timer_v2; get valid names from search-ops. returns the new op's id (use it with link-ports / set-port-value) and its port names. optional x/y place it in the patch editor view.", { "objName": z.string(), "x": z.number().optional(), "y": z.number().optional() },
        async ({ objName, x, y }) =>
        {
            logMcp("add op " + objName);

            const uiAttribs = {};
            if (x !== undefined || y !== undefined) uiAttribs.translate = { "x": x || 0, "y": y || 0 };

            let newOp;
            try
            {
                newOp = await addOpUndoable(objName, uiAttribs);
            }
            catch (e)
            {
                return respondError("could not add op \"" + objName + "\": " + e.message);
            }

            if (!newOp) return respondError("could not add op \"" + objName + "\" (no such op? see search-ops)");

            const portsIn = newOp.portsIn.map((p) => p.name);
            const portsOut = newOp.portsOut.map((p) => p.name);

            return respondText("added " + objName + " with id " + newOp.id + "; portsIn: [" + portsIn.join(", ") + "]; portsOut: [" + portsOut.join(", ") + "]");
        }
    );

    server.tool(
        "delete-op",
        "delete an op from the current patch by its id (see cables://patch.json for op ids); this also removes any links connected to it", { "opId": z.string() },
        ({ opId }) =>
        {
            logMcp("delete " + opLabel(opId));

            const targetOp = CABLES.patch.getOpById(opId);
            if (!targetOp) return respondError("no op found with id " + opId);

            const objName = targetOp.objName;

            CABLES.patch.deleteOp(opId);
            const stillThere = !!CABLES.patch.getOpById(opId);

            if (stillThere) return respondError("could not delete op " + opId);
            return respondText("deleted " + objName + " (" + opId + ")");
        }
    );

    server.tool(
        "save-patch",
        "save the current patch to disk/server, the same as the editor's own save action (ctrl+s). skips confirmation dialogs since there is no user to click through them.", {},
        async () =>
        {
            logMcp("save patch");

            try
            {
                await savePatch();
                return respondText("patch saved");
            }
            catch (e)
            {
                return respondError("save failed: " + e.message);
            }
        }
    );

    server.tool(
        "set-patch-name",
        "rename the current patch (its title), the same as the editor's patch title dialog. the new name is stored right away, no save-patch needed.", { "name": z.string() },
        async ({ name }) =>
        {
            logMcp("set patch name \"" + name + "\"");

            if (!name.trim()) return respondError("patch name must not be empty");

            try
            {
                const newName = await withTimeout(setPatchName(name), 10000, "setProjectName");
                return respondText("patch renamed to \"" + newName + "\"");
            }
            catch (e)
            {
                return respondError("could not rename patch: " + e.message);
            }
        }
    );

    server.tool(
        "list-commands",
        "list the cables editor commands (the same as in the command palette), with category and description. optional str filters by name/category/description. run them with run-command.", { "str": z.string().optional() },
        ({ str }) =>
        {
            logMcp("list commands" + (str ? " \"" + str + "\"" : ""));

            const filter = (str || "").toLowerCase();
            const cmds = CABLES.CMD.commands
                .filter((c) => c && c.func)
                .filter((c) => !filter || ((c.cmd || "") + " " + (c.category || "") + " " + (c.infotext || "")).toLowerCase().indexOf(filter) > -1)
                .map((c) => ({ "name": c.cmd, "category": c.category, "description": c.infotext }));

            return respondText(cmds.length ? JSON.stringify(cmds, null, 1) : "no commands found");
        }
    );

    server.tool(
        "run-command",
        "run a cables editor command by its name, exactly as listed by list-commands (the same as selecting it in the command palette). many commands act on the currently selected ops.", { "name": z.string() },
        async ({ name }) =>
        {
            logMcp("run command \"" + name + "\"");

            const cmd = CABLES.CMD.commands.find((c) => c && c.cmd == name);
            if (!cmd || !cmd.func) return respondError(cmd ? "command \"" + name + "\" has no function" : "no command named \"" + name + "\", use list-commands");

            try
            {
                await cmd.func();
                return respondText("executed command " + name);
            }
            catch (e)
            {
                return respondError("command failed: " + e.message);
            }
        }
    );

    server.tool(
        "set-canvas-size",
        "set the size of the rendering canvas in pixels, the same as the editor's \"change canvas size\" command", { "width": z.number(), "height": z.number() },
        ({ width, height }) =>
        {
            logMcp("set canvas size " + width + "x" + height);

            const w = Math.round(width);
            const h = Math.round(height);

            gui.canvasManager.setSize(w, h);
            if (gui.canvasManager.mode != gui.canvasManager.CANVASMODE_POPOUT)
            {
                gui.rendererWidth = w;
                gui.rendererHeight = h;
            }
            else gui.canvasManager.subWindow.resizeTo(w, h);
            gui.setLayout();

            return respondText("canvas size set to " + w + "x" + h);
        }
    );

    server.tool(
        "get-op-docs",
        "get the documentation of an op by its full op name (objName), e.g. Ops.Gl.Meshes.Circle_v2: summary, description, port documentation, ports layout, libs/dependencies and whether a newer version exists (oldVersion)", { "objName": z.string() },
        ({ objName }) =>
        {
            logMcp("op docs " + objName);

            const doc = getOpDocData(objName);
            if (!doc) return respondError("no op docs found for \"" + objName + "\", use search-ops to find op names");

            return respondText(JSON.stringify(doc, null, 1));
        }
    );

    server.tool(
        "list-op-docs",
        "list all documented ops, one per line as \"name: summary\". optional str filters by name/summary. old versions and hidden ops are left out unless includeOld / includeHidden is true. use get-op-docs for the full documentation of an op.", { "str": z.string().optional(), "includeOld": z.boolean().optional(), "includeHidden": z.boolean().optional() },
        ({ str, includeOld, includeHidden }) =>
        {
            logMcp("list op docs" + (str ? " \"" + str + "\"" : ""));

            const filter = (str || "").toLowerCase();
            const lines = gui.opDocs.getAll()
                .filter((d) => d && d.name)
                .filter((d) => includeOld || !d.oldVersion)
                .filter((d) => includeHidden || !d.hidden)
                .filter((d) => !filter || (d.name + " " + (d.summary || "")).toLowerCase().indexOf(filter) > -1)
                .map((d) => d.name + ": " + (d.summary || ""));

            return respondText(lines.length ? lines.length + " ops\n" + lines.join("\n") : "no ops found");
        }
    );

    server.tool(
        "get-jobs",
        "list what the editor is loading: \"ui\" are editor jobs (the ui loading indicator, e.g. loading op code or docs), \"patch\" are asset loading tasks started by ops in the patch (e.g. textures, files, libs). running entries show how long they have been running, one running for a long time is probably stuck. optional numFinished also lists the most recent finished entries of both with their duration.", { "numFinished": z.number().optional() },
        ({ numFinished }) =>
        {
            logMcp("get jobs");

            const now = Date.now();
            const last = (arr) => (numFinished ? arr.slice(-numFinished) : []);

            const uiJobs = gui.jobs().getList();
            const ui = {
                "running": uiJobs.filter((j) => !j.finished).map((j) => ({ "id": j.id, "title": j.title, "runningMs": now - j.timeStart })),
                "finished": last(uiJobs.filter((j) => j.finished)).map((j) => ({ "id": j.id, "title": j.title, "durationMs": j.timeEnd - j.timeStart }))
            };

            const patchTask = (t) =>
            {
                const r = { "type": t.type, "name": t.name };
                if (t.op) r.op = { "id": t.op.id, "title": t.op.getTitle() };
                if (t.finished) r.durationMs = t.timeEnd - t.timeStart;
                else r.runningMs = now - t.timeStart;
                return r;
            };
            const patchTasks = gui.corePatch().loading.getList();
            const patch = {
                "running": patchTasks.filter((t) => !t.finished).map(patchTask),
                "finished": last(patchTasks.filter((t) => t.finished)).map(patchTask)
            };

            if (!numFinished)
            {
                delete ui.finished;
                delete patch.finished;
            }

            return respondText(JSON.stringify({ "ui": ui, "patch": patch }, null, 1));
        }
    );

    server.tool(
        "get-build-info",
        "build info of the code that is running in the editor right now (compiled into the bundles, not read from disk): when the ui and core were built and from which git commit. ageSeconds is how long ago that was. use it after reloading the editor to check that a change is live: created has to be newer than the edit. serverStarted is when this mcp server started (changes with every editor reload), loading/runningJobs tell if the editor or patch is still loading.", {},
        () =>
        {
            logMcp("get build info");

            const now = Date.now();
            const describe = (build) =>
            {
                if (!build) return null;
                const r = { "created": build.created, "ageSeconds": Math.round((now - build.timestamp) / 1000) };
                if (build.git) r.git = { "branch": build.git.branch, "commit": build.git.commit, "message": build.git.message };
                return r;
            };

            const loaderInfo = (window.CABLESUILOADER && CABLESUILOADER.buildInfo) || {};

            let runningJobs = 0;
            const uiJobs = gui.jobs().getList();
            for (let i = 0; i < uiJobs.length; i++)
                if (!uiJobs[i].finished) runningJobs++;
            const patchTasks = gui.corePatch().loading.getList();
            for (let i = 0; i < patchTasks.length; i++)
                if (!patchTasks[i].finished) runningJobs++;

            return respondText(JSON.stringify(
            {
                "now": new Date(now).toISOString(),
                "serverStarted": window.cablesMcpServerStarted,
                "loading": runningJobs > 0,
                "runningJobs": runningJobs,
                "ui": describe(CABLES.UI.build || loaderInfo.ui),
                "core": describe(CABLES.build || loaderInfo.core),
                "api": describe(loaderInfo.api)
            }, null, 1));
        }
    );

    server.tool(
        "reload-editor",
        "reload the whole editor page, e.g. to load newly built ui code. this mcp server restarts with it, so the answer only confirms the reload was triggered. afterwards poll get-build-info until it answers again with a newer serverStarted and loading false. with unsaved changes it does not reload (the editor would block on a leave-page dialog) unless unsaved is \"save\" (save the patch first) or \"discard\" (reload without saving, the changes are lost).", { "unsaved": z.enum(["save", "discard"]).optional() },
        async ({ unsaved }) =>
        {
            logMcp("reload editor" + (unsaved ? " (" + unsaved + " unsaved)" : ""));

            const cmd = CABLES.CMD.commands.find((c) => c && c.cmd == "Reload Editor");
            if (!cmd || !cmd.func) return respondError("no \"Reload Editor\" command found");

            if (!gui.savedState.isSaved)
            {
                if (unsaved == "save")
                {
                    try
                    {
                        await savePatch();
                    }
                    catch (e)
                    {
                        return respondError("not reloading, save failed: " + e.message);
                    }
                }
                else if (unsaved == "discard") gui.savedState.setSavedAll("mcp reload-editor");
                else return respondError("not reloading: the patch has unsaved changes, call again with unsaved \"save\" or \"discard\"");
            }

            setTimeout(() => { cmd.func(); }, RELOAD_EDITOR_DELAY_MS);
            return respondText(JSON.stringify({ "reloading": true, "serverStarted": window.cablesMcpServerStarted }));
        }
    );

    server.tool(
        "ui-profiler-start",
        "clear the editor's ui profiler and start measuring from now on (the same data as the ui profiler tab). every gui.uiProfiler.start(name)/finish() in the ui code is one measurement. do the actions to measure afterwards (e.g. select ops, drag, reload), then read the result with ui-profiler-read.", {},
        () =>
        {
            logMcp("ui profiler start");

            gui.uiProfiler.ignore = false;
            gui.uiProfiler.clear();
            window.cablesMcpUiProfilerStarted = performance.now();
            return respondText("ui profiler cleared and measuring");
        }
    );

    server.tool(
        "ui-profiler-read",
        "read the ui profiler measurements since ui-profiler-start: per measured name the count, average/max/last time in ms (over the most recent times the profiler keeps, see keptTimes) and estTotalMs (count * average). sorted by estTotalMs, so the biggest cost is first. optional filter only lists names containing that text, limit the number of entries (default 30).", { "filter": z.string().optional(), "limit": z.number().optional() },
        ({ filter, limit }) =>
        {
            logMcp("ui profiler read");

            const measures = gui.uiProfiler._measures;
            const entries = [];
            for (const name in measures)
            {
                if (filter && name.indexOf(filter) == -1) continue;

                const times = measures[name].times || [];
                if (!times.length) continue;

                let sum = 0;
                let max = 0;
                for (let i = 0; i < times.length; i++)
                {
                    sum += times[i];
                    max = Math.max(max, times[i]);
                }
                const avg = sum / times.length;
                const round = (v) => Math.round(v * 1000) / 1000;

                const entry = {
                    "name": name,
                    "count": measures[name].count,
                    "avgMs": round(avg),
                    "maxMs": round(max),
                    "lastMs": round(times[times.length - 1]),
                    "estTotalMs": round(avg * measures[name].count),
                    "keptTimes": times.length
                };
                if (measures[name].text) entry.text = measures[name].text;
                entries.push(entry);
            }

            entries.sort((a, b) => b.estTotalMs - a.estTotalMs);

            const result = {
                "measuringMs": window.cablesMcpUiProfilerStarted ? Math.round(performance.now() - window.cablesMcpUiProfilerStarted) : null,
                "numNames": entries.length,
                "entries": entries.slice(0, limit || 30)
            };
            return respondText(JSON.stringify(result, null, 1));
        }
    );

    registerOpFileTools(server);
    registerPatchJsonTools(server);
    registerAnimTools(server);
    registerScreenshotTools(server);
    registerPatchViewTools(server);
    registerTidyUpTools(server);
    registerConsoleTools(server);
    registerPatchInfoTools(server);

    return server;
}

const httpServer = http.createServer(async (req, res) =>
{
    if (req.url !== "/mcp")
    {
        res.writeHead(404).end();
        return;
    }

    const mcpServer = buildMcpServer();
    const transport = new StreamableHTTPServerTransport.StreamableHTTPServerTransport({ "sessionIdGenerator": undefined });

    res.on("close", () =>
    {
        transport.close();
        mcpServer.close();
    });

    await mcpServer.connect(transport);
    await transport.handleRequest(req, res);
});

// close() only stops accepting new connections and calls back once all open ones are gone,
// keep-alive connections of the mcp client would keep the port busy, so they are closed right away
function stopServer(server)
{
    console.log("stop mcp")
    return new Promise((resolve) =>
    {
        if (!server || !server.listening) { resolve(); return; }

        server.close(() => { resolve(); });
        if (server.closeAllConnections) server.closeAllConnections();
    });
}

// the port can still be in use for a moment after the previous server was stopped, so retry instead of giving up
const instanceToken = {};
window.cablesMcpInstance = instanceToken;

function isCurrentInstance()
{
    return window.cablesMcpInstance === instanceToken;
}

function listen(retriesLeft)
{
    if (!isCurrentInstance()) return;

    const onListenError = (e) =>
    {
        if (e.code === "EADDRINUSE" && retriesLeft > 0)
        {
            setTimeout(() => { listen(retriesLeft - 1); }, LISTEN_RETRY_MS);
            return;
        }
        logMcp("mcp server error: " + e.message);
    };

    httpServer.once("error", onListenError);
    httpServer.listen(MCP_PORT, () =>
    {
        httpServer.off("error", onListenError);
        if (!isCurrentInstance())
        {
            stopServer(httpServer);
            return;
        }
        httpServer.on("error", (e) => { logMcp("mcp server error: " + e.message); });

        window.cablesMcpHttpServer = httpServer;
        window.cablesMcpServerStarted = new Date().toISOString();
        window.cablesMcpServerStarts = (window.cablesMcpServerStarts || 0) + 1;

        let startLog = "mcp server " + (window.cablesMcpServerStarts > 1 ? "restarted" : "started") + " on port " + MCP_PORT;
        if (window.cablesMcpServerStarts == 1) startLog += ", " + Object.keys(currentServer._registeredTools).length + " tools";
        logMcp(startLog);
        console.log("MCP server listening on http://localhost:" + MCP_PORT + "/mcp");
        outStarted.set(true);
    });
}

// start capturing right away so messages from before the first get-console-logs call are kept, without the debug port there is nothing to capture
connectDevTools().catch(() => {});

// after an op reload the server of the previous instance may still be running, it has to release the port first
op.startMcpServer = () =>
{
    window.cablesMcpInstance = instanceToken;
    stopServer(window.cablesMcpHttpServer).then(() => { listen(LISTEN_MAX_RETRIES); });
};
op.startMcpServer();

function checkSingleServerOp()
{
    const serverOps = op.patch.getOpsByObjName(op.objName);
    if (serverOps.length > 1) op.setUiError("multipleServerOps", "there are " + serverOps.length + " " + op.objName + " ops in this patch, only one of them can run the mcp server. delete the others.", 2);
    else op.setUiError("multipleServerOps", null);
}

const opAddedListener = op.patch.on(CABLES.Patch.EVENT_OP_ADDED, checkSingleServerOp);
const opDeletedListener = op.patch.on(CABLES.Patch.EVENT_OP_DELETED, checkSingleServerOp);
checkSingleServerOp();

// when the running server op is deleted (not reloaded) another server op in the patch takes over
op.onDelete = (reloadingOp) =>
{
    const wasRunning = isCurrentInstance();
    logMcp("stop mcp server");
    if (window.cablesMcpHttpServer === httpServer) window.cablesMcpHttpServer = null;
    if (isCurrentInstance()) window.cablesMcpInstance = null;
    op.patch.off(opAddedListener);
    op.patch.off(opDeletedListener);

    const otherServerOps = op.patch.getOpsByObjName(op.objName);
    if (wasRunning && !reloadingOp && otherServerOps.length > 0 && otherServerOps[0].startMcpServer) otherServerOps[0].startMcpServer();
    if (devToolsSocket) devToolsSocket.close();
    stopServer(httpServer).then(() => { console.log("Server closed"); });
};

}
};






// **************************************************************
// 
// Ops.Gl.MainLoop_v2
// 
// **************************************************************

Ops.Gl.MainLoop_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    hdpi = op.inFloat("Max Pixel Density (DPR)", 2),
    fpsLimit = op.inInt("FPS Limit", 0),
    reduceFocusFPS = op.inBool("Reduce FPS unfocussed", false),
    clear = op.inBool("Transparent", false),
    active = op.inBool("Active", 1),
    inFocus = op.inBool("Focus canvas", 1),
    trigger = op.outTrigger("trigger"),
    width = op.outNumber("width"),
    height = op.outNumber("height"),
    outPixel = op.outNumber("Pixel Density");

op.onAnimFrame = render;
hdpi.onChange = updateHdpi;

const cgl = op.patch.cg = (op.patch.cgl || new CABLES.CGL.Context(op.patch));
if (!cgl.gl) op.setUiError("nogl", "No WebGl support in Browser", 3);

let rframes = 0;
let rframeStart = 0;
let timeOutTest = null;
let addedListener = false;
if (!op.patch.cgl) op.setUiAttribs({ "error": "No webgl cgl context" });

const identTranslate = vec3.create();
vec3.set(identTranslate, 0, 0, 0);
const identTranslateView = vec3.create();
vec3.set(identTranslateView, 0, 0, -2);

let firstTime = true;
let fsElement = null;
let winhasFocus = true;
let winVisible = true;
let lastFrame = -1;
let duplicate = 0;
window.addEventListener("blur", () => { winhasFocus = false; });
window.addEventListener("focus", () => { winhasFocus = true; });
document.addEventListener("visibilitychange", () => { winVisible = !document.hidden; });
if (CABLES.UI) gui.canvasManager.addCgContext(op.patch.cgl);

testMultiMainloop();

// op.patch.cgl.cgCanvas.forceAspect = 1.7777777;
op.patch.tempData.mainloopOp = this;

op.patch.cgl.canvas.classList.add("cablescontext");
op.patch.cgl.canvas.dataset.contextname = "cgl";
op.patch.cgl.canvas.dataset.api = "webgl";

if (CABLES.UI) gui.setLayout();

function updateHdpi()
{
    setPixelDensity();

    if (CABLES.UI)
    {
        if (hdpi.get() < 1)
            op.patch.cgl.canvas.style.imageRendering = "pixelated";
    }

    op.patch.cgl.updateSize();
    if (CABLES.UI) gui.setLayout();
}

active.onChange = function ()
{
    op.patch.removeOnAnimFrame(op);

    if (active.get())
    {
        op.setUiAttrib({ "extendTitle": "" });
        op.onAnimFrame = render;
        op.patch.addOnAnimFrame(op);
        op.log("adding again!");
    }
    else
    {
        op.setUiAttrib({ "extendTitle": "Inactive" });
    }
};

function getFpsLimit()
{
    if (reduceFocusFPS.get())
    {
        if (!winVisible) return 10;
        if (!winhasFocus) return 30;
    }

    return fpsLimit.get();
}

op.onDelete = function ()
{
    cgl.gl.clearColor(0, 0, 0, 0);
    cgl.gl.clear(cgl.gl.COLOR_BUFFER_BIT | cgl.gl.DEPTH_BUFFER_BIT);
};

function setPixelDensity()
{
    if (hdpi.get() != 0) op.patch.cgl.pixelDensity = Math.min(hdpi.get(), window.devicePixelRatio);
    else op.patch.cgl.pixelDensity = window.devicePixelRatio;
}

function render(time, frame, delta)
{
    if (frame === lastFrame)
    {
        if (duplicate < 10) console.warn("duplicate frame?!");
        duplicate++;
        return;
    }
    lastFrame = frame;

    if (!active.get()) return;
    if (cgl.aborted || cgl.canvas.clientWidth === 0 || cgl.canvas.clientHeight === 0) return;

    op.patch.cg = cgl;

    setPixelDensity();

    // if (hdpi.get())op.patch.cgl.pixelDensity = window.devicePixelRatio;

    const startTime = performance.now();

    op.patch.config.fpsLimit = getFpsLimit();

    if (cgl.canvasWidth == -1)
    {
        cgl.setCanvas(op.patch.config.glCanvasId);
        return;
    }

    if (cgl.canvasWidth != width.get() || cgl.canvasHeight != height.get())
    {
        width.set(cgl.canvasWidth / 1);
        height.set(cgl.canvasHeight / 1);
    }

    if (CABLES.now() - rframeStart > 1000)
    {
        CGL.fpsReport = CGL.fpsReport || [];
        if (op.patch.loading.getProgress() >= 1.0 && rframeStart !== 0) CGL.fpsReport.push(rframes);
        rframes = 0;
        rframeStart = CABLES.now();
    }
    cgl.lastShader = null;
    cgl.lastMesh = null;

    cgl.renderStart(cgl, identTranslate, identTranslateView);

    if (!clear.get()) cgl.gl.clearColor(0, 0, 0, 1);
    else cgl.gl.clearColor(0, 0, 0, 0);

    cgl.gl.clear(cgl.gl.COLOR_BUFFER_BIT | cgl.gl.DEPTH_BUFFER_BIT);

    trigger.trigger();

    if (cgl.lastMesh) cgl.lastMesh.unBind();

    if (CGL.Texture.previewTexture)
    {
        if (!CGL.Texture.texturePreviewer) CGL.Texture.texturePreviewer = new CGL.Texture.texturePreview(cgl);
        CGL.Texture.texturePreviewer.render(CGL.Texture.previewTexture);
    }
    cgl.renderEnd(cgl);

    op.patch.cg = null;

    if (!clear.get())
    {
        cgl.gl.clearColor(1, 1, 1, 1);
        cgl.gl.colorMask(false, false, false, true);
        cgl.gl.clear(cgl.gl.COLOR_BUFFER_BIT);
        cgl.gl.colorMask(true, true, true, true);
    }

    if (!cgl.tempData.phong) cgl.tempData.phong = {};
    rframes++;
    if (firstTime)
    {
        if (inFocus.get()) cgl.canvas.focus();
        firstTime = false;
    }

    outPixel.set(op.patch.cgl.pixelDensity);
    op.patch.cgl.profileData.profileMainloopMs = performance.now() - startTime;

    op.patch.emitEvent("renderedFrame", { "ms": performance.now() - startTime, "type": "webgl", "canvas": cgl.canvas, "name": "cgl" });
}

function testMultiMainloop()
{
    clearTimeout(timeOutTest);
    timeOutTest = setTimeout(
        () =>
        {
            if (op.patch.getOpsByObjName(op.name).length > 1)
            {
                op.setUiError("multimainloop", "there should only be one mainloop op!");
                if (!addedListener) addedListener = op.patch.addEventListener("onOpDelete", testMultiMainloop);
            }
            else op.setUiError("multimainloop", null, 1);
        }, 500);
}

}
};






// **************************************************************
// 
// Ops.Trigger.Sequence
// 
// **************************************************************

Ops.Trigger.Sequence= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    exe = op.inTrigger("exe"),
    cleanup = op.inTriggerButton("Clean up connections");

const
    exes = [],
    triggers = [],
    num = 16;

let
    updateTimeout = null,
    connectedOuts = [];

exe.onTriggered = triggerAll;

/* minimalcore:start */
cleanup.onTriggered = clean;
cleanup.setUiAttribs({ "hideParam": true, "hidePort": true });
op.setUiAttrib({ "resizable": true, "resizableY": false, "stretchPorts": true });

/* minimalcore:end */

for (let i = 0; i < num; i++)
{
    const p = op.outTrigger("trigger " + i);
    triggers.push(p);
    p.onLinkChanged = updateButton;

    if (i < num - 1)
    {
        let newExe = op.inTrigger("exe " + i);
        newExe.onTriggered = triggerAll;
        exes.push(newExe);
    }
}

updateConnected();

function updateConnected()
{
    connectedOuts.length = 0;
    for (let i = 0; i < triggers.length; i++)
        if (triggers[i].links.length > 0) connectedOuts.push(triggers[i]);
}

function updateButton()
{

    updateConnected();

    /* minimalcore:start */
    clearTimeout(updateTimeout);
    updateTimeout = setTimeout(() =>
    {
        let show = false;
        for (let i = 0; i < triggers.length; i++)
            if (triggers[i].links.length > 1) show = true;

        cleanup.setUiAttribs({ "hideParam": !show });

        if (op.isCurrentUiOp()) op.refreshParams();
    }, 60);

    /* minimalcore:end */
}

function triggerAll()
{
    // for (let i = 0; i < triggers.length; i++) triggers[i].trigger();
    for (let i = 0; i < connectedOuts.length; i++) connectedOuts[i].trigger();
}

/* minimalcore:start */
function clean()
{
    let count = 0;
    for (let i = 0; i < triggers.length; i++)
    {
        let removeLinks = [];

        if (triggers[i].links.length > 1)
            for (let j = 1; j < triggers[i].links.length; j++)
            {
                while (triggers[count].links.length > 0) count++;

                removeLinks.push(triggers[i].links[j]);
                const otherPort = triggers[i].links[j].getOtherPort(triggers[i]);
                op.patch.link(op, "trigger " + count, otherPort.op, otherPort.name);
                count++;
            }

        for (let j = 0; j < removeLinks.length; j++) removeLinks[j].remove();
    }
    updateButton();
    updateConnected();
}

/* minimalcore:end */

}
};






// **************************************************************
// 
// Ops.Gl.RenderToTexture_v3
// 
// **************************************************************

Ops.Gl.RenderToTexture_v3= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    render = op.inTrigger("render"),
    inSize = op.inSwitch("Size", ["Canvas", "Manual"], "Canvas"),
    width = op.inInt("texture width", 512),
    height = op.inInt("texture height", 512),
    aspect = op.inBool("Auto Aspect", true),
    tfilter = op.inSwitch("filter", ["nearest", "linear", "mipmap"], "linear"),
    twrap = op.inSwitch("Wrap", ["Clamp", "Repeat", "Mirror"], "Repeat"),
    msaa = op.inSwitch("MSAA", ["none", "2x", "4x", "8x"], "none"),
    trigger = op.outTrigger("trigger"),
    tex = op.outTexture("texture"),
    texDepth = op.outTexture("textureDepth"),
    outFb = op.outObject("Framebuffer", null, "framebuffer"),
    inPixelFormat = op.inDropDown("Pixel Format", CGL.Texture.PIXELFORMATS, CGL.Texture.PFORMATSTR_RGBA8UB),
    depth = op.inBool("Depth", true),
    inDepth = op.inObject("Depth Buffer", null, "framebuffer"),
    clear = op.inBool("Clear", true);

const cgl = op.patch.cgl;
let fb = null;
let reInitFb = true;

op.setPortGroup("Size", [inSize, width, height, aspect]);

inPixelFormat.onChange =
    depth.onChange =
    clear.onChange =
    tfilter.onChange =
    twrap.onChange =
    msaa.onChange = initFbLater;

inSize.onChange = updateUi;

render.onTriggered =
    op.preRender = doRender;

updateUi();

function updateUi()
{
    width.setUiAttribs({ "greyout": inSize.get() != "Manual" });
    height.setUiAttribs({ "greyout": inSize.get() != "Manual" });
    aspect.setUiAttribs({ "greyout": inSize.get() != "Manual" });
}

function initFbLater()
{
    reInitFb = true;
}

function doRender()
{
    CGL.TextureEffect.checkOpNotInTextureEffect(op);

    if (!fb || reInitFb)
    {
        if (fb) fb.delete();

        let selectedWrap = CGL.Texture.WRAP_REPEAT;
        if (twrap.get() == "Clamp") selectedWrap = CGL.Texture.WRAP_CLAMP_TO_EDGE;
        else if (twrap.get() == "Mirror") selectedWrap = CGL.Texture.WRAP_MIRRORED_REPEAT;

        let selectFilter = CGL.Texture.FILTER_NEAREST;
        if (tfilter.get() == "nearest") selectFilter = CGL.Texture.FILTER_NEAREST;
        else if (tfilter.get() == "linear") selectFilter = CGL.Texture.FILTER_LINEAR;
        else if (tfilter.get() == "mipmap") selectFilter = CGL.Texture.FILTER_MIPMAP;

        if (inPixelFormat.get().indexOf("loat") > -1 && tfilter.get() == "mipmap") op.setUiError("fpmipmap", "Can't use mipmap and float texture at the same time");
        else op.setUiError("fpmipmap", null);

        if (cgl.glVersion >= 2)
        {
            let ms = true;
            let msSamples = 4;

            if (msaa.get() == "none")
            {
                msSamples = 0;
                ms = false;
            }
            if (msaa.get() == "2x") msSamples = 2;
            if (msaa.get() == "4x") msSamples = 4;
            if (msaa.get() == "8x") msSamples = 8;

            fb = new CGL.Framebuffer2(cgl, 8, 8, {
                "name": "render2texture " + op.id,
                "pixelFormat": inPixelFormat.get(),
                "multisampling": ms,
                "multisamplingSamples": msSamples,
                "wrap": selectedWrap,
                "filter": selectFilter,
                "depth": depth.get(),
                "clear": clear.get()
            });

            outFb.setRef(fb);
        }
        else
        {
            fb = new CGL.Framebuffer(cgl, 8, 8, { "isFloatingPointTexture": false, "clear": clear.get() });
        }

        if (fb && fb.valid)
        {
            texDepth.setRef(fb.getTextureDepth());
            reInitFb = false;
        }
        else
        {
            fb = null;
            reInitFb = true;
        }
    }

    let setAspect = aspect.get();

    if (inSize.get() == "Canvas")
    {
        setAspect = true;
        width.set(op.patch.cgl.checkTextureSize(cgl.canvasWidth));
        height.set(op.patch.cgl.checkTextureSize(cgl.canvasHeight));
    }

    if (fb.getWidth() != op.patch.cgl.checkTextureSize(width.get()) || fb.getHeight() != op.patch.cgl.checkTextureSize(height.get()))
    {
        fb.setSize(
            op.patch.cgl.checkTextureSize(width.get()),
            op.patch.cgl.checkTextureSize(height.get()));
    }

    fb.renderStart(cgl);

    if (inDepth.get())
    {
        cgl.gl.bindFramebuffer(cgl.gl.READ_FRAMEBUFFER, inDepth.get()._frameBuffer);

        cgl.gl.blitFramebuffer(
            0, 0, width.get(), height.get(), // src rect
            0, 0, width.get(), height.get(), // dst rect
            cgl.gl.DEPTH_BUFFER_BIT, // what to copy
            cgl.gl.NEAREST // must be NEAREST for depth
        );
    }

    cgl.pushViewPort(0, 0, width.get(), height.get());

    if (setAspect) mat4.perspective(cgl.pMatrix, 45, width.get() / height.get(), 0.1, 1000.0);

    trigger.trigger();
    fb.renderEnd(cgl);

    cgl.popViewPort();

    texDepth.setRef(fb.getTextureDepth());
    tex.setRef(fb.getTextureColor());
}

//

}
};






// **************************************************************
// 
// Ops.Gl.Meshes.FullscreenRectangle_v2
// 
// **************************************************************

Ops.Gl.Meshes.FullscreenRectangle_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"shader_frag":"UNI sampler2D tex;\nIN vec2 texCoord;\n\nvoid main()\n{\n    outColor= texture(tex,texCoord);\n}\n\n","shader_vert":"{{MODULES_HEAD}}\n\nIN vec3 vPosition;\nUNI mat4 projMatrix;\nUNI mat4 mvMatrix;\nUNI vec2 texScale;\nUNI vec2 texOffset;\n\nOUT vec2 texCoord;\nIN vec2 attrTexCoord;\n\nvoid main()\n{\n   vec4 pos=vec4(vPosition,  1.0);\n\n   texCoord=(vec2(attrTexCoord.x,(1.0-attrTexCoord.y))-0.5)*texScale+0.5+texOffset;\n\n   gl_Position = projMatrix * mvMatrix * pos;\n}\n",};
const
    render = op.inTrigger("render"),
    inScale = op.inSwitch("Scale", ["Fit", "Cover","Stretch"], "Fit"),
    inOffset = op.inFloatSlider("Offset", 0, -1, 1),
    flipY = op.inBool("Flip Y"),
    flipX = op.inBool("Flip X"),
    inTexture = op.inTexture("Texture"),
    trigger = op.outTrigger("trigger");

const cgl = op.patch.cgl;
let mesh = null;
let geom = new CGL.Geometry("fullscreen rectangle");
let x = 0, y = 0, w = 0, h = 0;

op.toWorkShouldNotBeChild("Ops.Gl.TextureEffects.ImageCompose", CABLES.Port.TYPE_FUNCTION);
op.toWorkPortsNeedToBeLinked(render);

flipX.onChange = rebuildFlip;
flipY.onChange = rebuildFlip;
render.onTriggered = doRender;
inTexture.onLinkChanged = updateUi;
inScale.onChange = updateScale;

const shader = new CGL.Shader(cgl, "fullscreenrectangle", this);
shader.setModules(["MODULE_VERTEX_POSITION", "MODULE_COLOR", "MODULE_BEGIN_FRAG"]);

shader.setSource(attachments.shader_vert, attachments.shader_frag);
shader.fullscreenRectUniform = new CGL.Uniform(shader, "t", "tex", 0);
shader.texScaleUni = new CGL.Uniform(shader, "2f", "texScale", [1, 1]);
shader.texOffsetUni = new CGL.Uniform(shader, "2f", "texOffset", [0, 0]);

let useShader = false;
let updateShaderLater = true;
let fitImageAspect = false;
let coverImageAspect = false;

updateUi();
updateScale();

inTexture.onChange = function ()
{
    updateShaderLater = true;
};

function updateUi()
{
    if (!CABLES.UI) return;
    flipY.setUiAttribs({ "greyout": !inTexture.isLinked() });
    flipX.setUiAttribs({ "greyout": !inTexture.isLinked() });
    inScale.setUiAttribs({ "greyout": !inTexture.isLinked() });
    inOffset.setUiAttribs({ "greyout": !inTexture.isLinked() || (!coverImageAspect && !fitImageAspect) });
}

function updateShader()
{
    let tex = inTexture.get();
    if (tex) useShader = true;
    else useShader = false;
}

op.preRender = function ()
{
    updateShader();
    shader.bind();
    if (mesh)mesh.render(shader);
    doRender();
};

function updateScale()
{
    fitImageAspect = inScale.get() == "Fit";
    coverImageAspect = inScale.get() == "Cover";
    updateUi();
}

function updateTexScale()
{
    const tex = inTexture.get();
    if (!coverImageAspect || !tex || !w || !h)
    {
        shader.texScaleUni.setValue([1, 1]);
        shader.texOffsetUni.setValue([0, 0]);
        return;
    }

    const texRatio = tex.width / tex.height;
    const viewRatio = w / h;
    const cropOffset = inOffset.get();

    if (texRatio > viewRatio)
    {
        const scaleX = viewRatio / texRatio;
        shader.texScaleUni.setValue([scaleX, 1]);
        const dirX = flipX.get() ? -1 : 1;
        shader.texOffsetUni.setValue([dirX * cropOffset * (1 - scaleX) / 2, 0]);
    }
    else
    {
        const scaleY = texRatio / viewRatio;
        shader.texScaleUni.setValue([1, scaleY]);
        const dirY = flipY.get() ? 1 : -1;
        shader.texOffsetUni.setValue([0, dirY * cropOffset * (1 - scaleY) / 2]);
    }
}

function doRender()
{
    if (cgl.viewPort[2] != w || cgl.viewPort[3] != h || !mesh) rebuild();

    if (updateShaderLater) updateShader();
    updateTexScale();

    cgl.pushPMatrix();
    mat4.identity(cgl.pMatrix);
    mat4.ortho(cgl.pMatrix, 0, w, h, 0, -10.0, 1000);

    cgl.pushModelMatrix();
    mat4.identity(cgl.mMatrix);

    cgl.pushViewMatrix();
    mat4.identity(cgl.vMatrix);

    if (fitImageAspect && inTexture.get())
    {
        const rat = inTexture.get().width / inTexture.get().height;

        let _h = h;
        let _w = h * rat;

        if (_w > w)
        {
            _h = w * 1 / rat;
            _w = w;
        }

        const offset = inOffset.get();
        cgl.pushViewPort((w - _w) / 2 * (1 + offset), (h - _h) / 2 * (1 - offset), _w, _h);
    }

    if (useShader)
    {
        if (inTexture.get()) cgl.setTexture(0, inTexture.get().tex);
        mesh.render(shader);
    }
    else
    {
        mesh.render(cgl.getShader());
    }

    cgl.gl.clear(cgl.gl.DEPTH_BUFFER_BIT);

    cgl.popPMatrix();
    cgl.popModelMatrix();
    cgl.popViewMatrix();

    if (fitImageAspect && inTexture.get()) cgl.popViewPort();

    trigger.trigger();
}

function rebuildFlip()
{
    mesh = null;
}

function rebuild()
{
    if (cgl.viewPort[2] == w && cgl.viewPort[3] == h && mesh) return;

    let xx = 0, xy = 0;

    w = cgl.viewPort[2];
    h = cgl.viewPort[3];

    geom.vertices = new Float32Array([
        xx + w, xy + h, 0.0,
        xx, xy + h, 0.0,
        xx + w, xy, 0.0,
        xx, xy, 0.0
    ]);

    let tc = null;

    if (flipY.get())
        tc = new Float32Array([
            1.0, 0.0,
            0.0, 0.0,
            1.0, 1.0,
            0.0, 1.0
        ]);
    else
        tc = new Float32Array([
            1.0, 1.0,
            0.0, 1.0,
            1.0, 0.0,
            0.0, 0.0
        ]);

    if (flipX.get())
    {
        tc[0] = 0.0;
        tc[2] = 1.0;
        tc[4] = 0.0;
        tc[6] = 1.0;
    }

    geom.setTexCoords(tc);

    geom.verticesIndices = new Uint16Array([
        2, 1, 0,
        3, 1, 2
    ]);

    geom.vertexNormals = new Float32Array([
        0, 0, 1,
        0, 0, 1,
        0, 0, 1,
        0, 0, 1,
    ]);
    geom.tangents = new Float32Array([
        -1, 0, 0,
        -1, 0, 0,
        -1, 0, 0,
        -1, 0, 0]);
    geom.biTangents == new Float32Array([
        0, -1, 0,
        0, -1, 0,
        0, -1, 0,
        0, -1, 0]);

    if (!mesh) mesh = new CGL.Mesh(cgl, geom);
    else mesh.setGeom(geom);
}

}
};






// **************************************************************
// 
// Ops.Gl.PixelProjection_v3
// 
// **************************************************************

Ops.Gl.PixelProjection_v3= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    render = op.inTrigger("render"),
    inSize = op.inSwitch("Size", ["Canvas", "ViewPort", "Manual"], "Canvas"),

    width = op.inFloat("Width", 500),
    height = op.inFloat("Height", 500),
    zNear = op.inFloat("frustum near", -500),
    zFar = op.inFloat("frustum far", 500),
    inAlign = op.inSwitch("Position 0,0", ["Top Left", "Top Right", "Center", "Bottom Right", "Bottom Left"], "Bottom Left"),

    flipX = op.inBool("Flip X", false),
    flipY = op.inBool("Flip Y", false),
    zeroY = op.inBool("Zero Y", false),
    trigger = op.outTrigger("trigger"),
    outWidth = op.outNumber("Size Width"),
    outHeight = op.outNumber("Size Height");

const cgl = op.patch.cgl;

op.setPortGroup("Size", [inSize, width, height]);
op.setPortGroup("Clipping", [zNear, zFar]);
op.setPortGroup("Flip", [flipX, flipY]);
op.toWorkPortsNeedToBeLinked(render);

render.onTriggered = exec;
inSize.onChange = updateSizeUI;
updateSizeUI();

function updateSizeUI()
{
    width.setUiAttribs({ "greyout": inSize.get() != "Manual" });
    height.setUiAttribs({ "greyout": inSize.get() != "Manual" });
}

function exec()
{
    let xl = 0;
    let yt = 0;
    let xr = 0;
    let yb = 0;

    let w = width.get();
    let h = height.get();

    let x0 = 0;
    let y0 = 0;

    if (inSize.get() == "Canvas")
    {
        w = xr = cgl.canvasWidth / cgl.pixelDensity;
        h = yb = cgl.canvasHeight / cgl.pixelDensity;
    }
    else if (inSize.get() == "ViewPort")
    {
        w = xr = cgl.viewPort[2];
        h = yb = cgl.viewPort[3];
    }
    else
    {
        xr = w;
        yb = h;
    }

    outWidth.set(w);
    outHeight.set(h);

    if (flipX.get())
    {
        const temp = xr;
        xr = x0;
        xl = temp;
    }

    if (flipY.get())
    {
        const temp = yb;
        yb = y0;
        yt = temp;
    }

    if (inAlign.get() === "Center")
    {
        xl -= w / 2;
        xr -= w / 2;
        yt -= h / 2;
        yb -= h / 2;
    }
    else
    if (inAlign.get() === "Bottom Right")
    {
        xl -= w;
        xr = x0;
        yt = y0;
        yb = -h;
    }
    else
    if (inAlign.get() === "Top Right")
    {
        xl -= w;
        xr = x0;
        yt -= h;
        yb = y0;
    }
    if (inAlign.get() === "Top Left")
    {
        xl = x0;
        xr = w;
        yt = -h;
        yb = y0;
    }

    cgl.pushPMatrix();

    mat4.ortho(
        cgl.pMatrix,
        xl,
        xr,
        yt,
        yb,
        zNear.get(),
        zFar.get()
    );

    trigger.trigger();
    cgl.popPMatrix();
}

}
};






// **************************************************************
// 
// Ops.Boolean.IfTrueThen_v2
// 
// **************************************************************

Ops.Boolean.IfTrueThen_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    exe = op.inTriggerButton("exe"),
    boolean = op.inBool("boolean", false),
    triggerThen = op.outTrigger("then"),
    triggerElse = op.outTrigger("else");

exe.onTriggered = exec;

function exec()
{
    if (boolean.get()) triggerThen.trigger();
    else triggerElse.trigger();
}

}
};






// **************************************************************
// 
// Ops.Extension.Mediapipe.MpHandCoordinate
// 
// **************************************************************

Ops.Extension.Mediapipe.MpHandCoordinate= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
// https://google.github.io/mediapipe/solutions/hands.html

const marks = ["WRIST", "THUMB_CMC", "THUMB_MCP", "THUMB_IP", "THUMB_TIP", "INDEX_FINGER_MCP", "INDEX_FINGER_PIP", "INDEX_FINGER_DIP", "INDEX_FINGER_TIP", "MIDDLE_FINGER_MCP", "MIDDLE_FINGER_PIP", "MIDDLE_FINGER_DIP", "MIDDLE_FINGER_TIP", "RING_FINGER_MCP", "RING_FINGER_PIP", "RING_FINGER_DIP", "RING_FINGER_TIP", "PINKY_MCP", "PINKY_PIP", "PINKY_DIP", "PINKY_TIP"];

const
    inHand = op.inArray("Hand Points"),
    inWhich = op.inDropDown("Joint", marks, "WRIST"),
    outX = op.outNumber("X"),
    outY = op.outNumber("Y"),
    outZ = op.outNumber("Z");

let idx = 0;

inWhich.onChange = () =>
{
    idx = marks.indexOf(inWhich.get());
    update();
};

inHand.onChange = update;

function update()
{
    const arr = inHand.get();

    if (arr && arr.length > idx * 3)
    {
        outX.set(arr[idx * 3 + 0]);
        outY.set(arr[idx * 3 + 1]);
        outZ.set(arr[idx * 3 + 2]);
    }
}

}
};






// **************************************************************
// 
// Ops.Math.Distance2d
// 
// **************************************************************

Ops.Math.Distance2d= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    x1 = op.inFloat("x1"),
    y1 = op.inFloat("y1"),
    x2 = op.inFloat("x2"),
    y2 = op.inFloat("y2"),
    dist = op.outNumber("distance");

x1.onChange =
y1.onChange =
x2.onChange =
y2.onChange = calc;

function calc()
{
    const xd = x2.get() - x1.get();
    const yd = y2.get() - y1.get();
    dist.set(Math.sqrt(xd * xd + yd * yd));
}

}
};






// **************************************************************
// 
// Ops.Math.Divide
// 
// **************************************************************

Ops.Math.Divide= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    number1 = op.inFloat("number1", 1),
    number2 = op.inFloat("number2", 2),
    result = op.outNumber("result");

op.setUiAttribs({ "mathTitle": true });

number1.onChange = number2.onChange = exec;
exec();

function exec()
{
    result.set(number1.get() / number2.get());
}

}
};






// **************************************************************
// 
// Ops.Math.MapRange
// 
// **************************************************************

Ops.Math.MapRange= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    v = op.inFloat("value", 0),
    old_min = op.inFloat("old min", 0),
    old_max = op.inFloat("old max", 1),
    new_min = op.inFloat("new min", 0),
    new_max = op.inFloat("new max", 1),
    easing = op.inDropDown("Easing", ["Linear", "Smoothstep", "Smootherstep"], "Linear"),
    inClamp = op.inBool("Clamp", true),
    result = op.outNumber("result", 0);

op.setPortGroup("Input Range", [old_min, old_max]);
op.setPortGroup("Output Range", [new_min, new_max]);

let doClamp = true;
let ease = 0;
let r = 0;

v.onChange =
    old_min.onChange =
    old_max.onChange =
    new_min.onChange =
    new_max.onChange = exec;

exec();

inClamp.onChange =
    () =>
    {
        doClamp = inClamp.get();
        exec();
    };

easing.onChange = function ()
{
    if (easing.get() == "Smoothstep") ease = 1;
    else if (easing.get() == "Smootherstep") ease = 2;
    else ease = 0;
};

function exec()
{
    const nMin = new_min.get();
    const nMax = new_max.get();
    const oMin = old_min.get();
    const oMax = old_max.get();
    let x = v.get();

    if (doClamp)
    {
        if (x >= Math.max(oMax, oMin))
        {
            result.set(nMax);
            return;
        }
        else
        if (x <= Math.min(oMax, oMin))
        {
            result.set(nMin);
            return;
        }
    }

    let reverseInput = false;
    const oldMin = Math.min(oMin, oMax);
    const oldMax = Math.max(oMin, oMax);
    if (oldMin != oMin) reverseInput = true;

    let reverseOutput = false;
    const newMin = Math.min(nMin, nMax);
    const newMax = Math.max(nMin, nMax);
    if (newMin != nMin) reverseOutput = true;

    let portion = 0;

    if (reverseInput) portion = (oldMax - x) * (newMax - newMin) / (oldMax - oldMin);
    else portion = (x - oldMin) * (newMax - newMin) / (oldMax - oldMin);

    if (reverseOutput) r = newMax - portion;
    else r = portion + newMin;

    if (ease === 0)
    {
        result.set(r);
    }
    else
    if (ease == 1)
    {
        x = Math.max(0, Math.min(1, (r - nMin) / (nMax - nMin)));
        result.set(nMin + x * x * (3 - 2 * x) * (nMax - nMin)); // smoothstep
    }
    else
    if (ease == 2)
    {
        x = Math.max(0, Math.min(1, (r - nMin) / (nMax - nMin)));
        result.set(nMin + x * x * x * (x * (x * 6 - 15) + 10) * (nMax - nMin)); // smootherstep
    }
}

}
};






// **************************************************************
// 
// Ops.Math.Multiply
// 
// **************************************************************

Ops.Math.Multiply= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    number1 = op.inFloat("number1", 1),
    number2 = op.inFloat("number2", 1),
    result = op.outNumber("result");

op.setUiAttribs({ "mathTitle": true });

number1.onChange = number2.onChange = update;
update();

function update()
{
    const n1 = number1.get();
    const n2 = number2.get();

    result.set(n1 * n2);
}

}
};






// **************************************************************
// 
// Ops.Math.Round
// 
// **************************************************************

Ops.Math.Round= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    number1 = op.inFloat("number"),
    decPlaces = op.inInt("Decimal Places", 0),
    result = op.outNumber("result");

let decm = 0;

number1.onChange = exec;
decPlaces.onChange = updateDecm;

updateDecm();

function updateDecm()
{
    decm = Math.pow(10, decPlaces.get());
    exec();
}

function exec()
{
    result.set(Math.round(number1.get() * decm) / decm);
}

}
};






// **************************************************************
// 
// Ops.Array.StringToArray_v3
// 
// **************************************************************

Ops.Array.StringToArray_v3= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    text = op.inStringEditor("text", "1,2,3"),

    separator = op.inSwitch("Separator", [",", ";", "Line Break", "Tab", "Custom"], ","),
    inCustSep = op.inString("Custom Separator", ""),
    inLines = op.inSwitch("Line Breaks", ["Separator", "Ignore"], "Separator"), // "As Arrays",

    inTypes = op.inSwitch("Type", ["Auto", "Numbers", "Strings"], "Auto"),
    trim = op.inBool("Trim", true),

    inReplNan = op.inBool("Replace Nan", true),
    inNan = op.inFloat("Replace Nan Value", -1),

    arr = op.outArray("array"),
    parsed = op.outTrigger("Parsed"),
    len = op.outNumber("length");

text.setUiAttribs({ "ignoreBigPort": true });

inLines.onChange =
inCustSep.onChange =
inNan.onChange =
    text.onChange =
    trim.onChange = parse;

separator.onChange =
inTypes.onChange =
inReplNan.onChange = updateUi;

function updateUi()
{
    inCustSep.setUiAttribs({ "greyout": separator.get() != "Custom" });

    inNan.setUiAttribs({ "greyout": !inReplNan.get() || inTypes.get() != "Numbers" });
    inReplNan.setUiAttribs({ "greyout": inTypes.get() != "Numbers" });
    parse();
}

updateUi();

function parse()
{
    if (!text.get())
    {
        arr.setRef([]);
        len.set(0);
        return;
    }

    let textInput = text.get();

    if (trim.get() && textInput)
    {
        textInput = textInput.replace(/^\s+|\s+$/g, "");
        textInput = textInput.trim();
    }
    let type = 0;
    if (inTypes.get() === "Numbers")type = 1;
    if (inTypes.get() === "Strings")type = 2;

    let r;
    let sep = separator.get();

    if (separator.get() === "Line Break") sep = "\n";
    if (separator.get() === "Tab") sep = "\t";
    if (separator.get() == "Custom")sep = inCustSep.get();

    r = textInput.split(sep);

    if (inLines.get() == "Separator")
    {
        textInput = r.join("\n");
        r = textInput.split("\n");
    }

    if (r[r.length - 1] === "") r.length -= 1;

    len.set(r.length);

    if (trim.get())
    {
        for (let i = 0; i < r.length; i++)
        {
            r[i] = r[i].replace(/^\s+|\s+$/g, "");
            r[i] = r[i].trim();
        }
    }

    op.setUiError("notnum", null);
    if (type === 0) // auto
    {
        for (let i = 0; i < r.length; i++)
        {
            if (!CABLES.isNumeric(r[i]))r[i] = String(r[i]);
            else r[i] = Number(r[i]);
        }
    }
    if (type === 1) // numbers
    {
        let hasStrings = false;
        for (let i = 0; i < r.length; i++)
        {
            r[i] = Number(r[i]);
            if (!CABLES.isNumeric(r[i]))
            {
                if (inReplNan.get()) r[i] = inNan.get();
                hasStrings = true;
            }
        }
        if (hasStrings)
        {
            op.setUiError("notnum", "Parse Error / Not all values numerical!", 1);
        }
    }
    if (type === 2) // strings
    {
        for (let i = 0; i < r.length; i++)
        {
            r[i] = String(r[i]);
        }
    }

    arr.setRef(r);
    parsed.trigger();
}

}
};






// **************************************************************
// 
// Ops.Array.ArrayGetNumber
// 
// **************************************************************

Ops.Array.ArrayGetNumber= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    array = op.inArray("array"),
    index = op.inInt("index"),
    valueInvalid = op.inFloat("Value Invalid Index", 0),
    value = op.outNumber("value"),
    outValidIndex = op.outBoolNum("Valid Index", true);

array.ignoreValueSerialize = true;
op.toWorkPortsNeedToBeLinked(array);
index.onChange = array.onChange = update;

function update()
{
    if (array.get())
    {
        const input = array.get()[index.get()];
        if (isNaN(input))
        {
            value.set(valueInvalid.get());
            outValidIndex.set(false);
        }
        else
        {
            outValidIndex.set(true);
            value.set(parseFloat(input));
        }
    }
}

}
};






// **************************************************************
// 
// Ops.WebAudio.MidiValueToFrequency
// 
// **************************************************************

Ops.WebAudio.MidiValueToFrequency= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    midiValuePort = op.inFloat("MIDI Value"),
    tuningPort = op.inFloat("Tuning", 440),
    frequencyPort = op.outNumber("Frequency");

midiValuePort.onChange =
    tuningPort.onChange = setFrequency;

function setFrequency()
{
    let frequency = freq(tuningPort.get(), midiValuePort.get());
    frequencyPort.set(frequency);
}

// Taken from danigb - https://github.com/danigb/midi-freq
function freq(tuning, midi)
{
    tuning = tuning || 440;
    if (arguments.length > 1) return freq(tuning)(midi);

    return function (m)
    {
        return m === 0 || (m > 0 && m < 128) ? Math.pow(2, (m - 69) / 12) * tuning : null;
    };
}

}
};






// **************************************************************
// 
// Ops.Local.Audio.Oscillator
// 
// **************************************************************

Ops.Local.Audio.Oscillator= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
// A Web Audio oscillator as a cables op. cables' WebAudio set has filters, gains,
// panners and a mixer but no current oscillator (only deprecated ones), so this
// fills that one gap. Frequency and detune glide (setTargetAtTime), so values coming
// in at camera rate don't click.
const
    inType = op.inSwitch("Type", ["sine", "square", "sawtooth", "triangle"], "sawtooth"),
    inFreq = op.inFloat("Frequency", 220),
    inMul = op.inFloat("Frequency Multiply", 1),
    inDetune = op.inFloat("Detune (cents)", 0),
    inGlide = op.inFloat("Glide (s)", 0.03),
    audioOut = op.outObject("Audio Out", null, "audioNode");

const audioCtx = CABLES.WEBAUDIO.createAudioContext(op);
const osc = audioCtx.createOscillator();
osc.type = inType.get();
osc.start();
audioOut.set(osc);

function glide(param, v)
{
    if (!isFinite(v)) return;
    const t = audioCtx.currentTime;
    param.cancelScheduledValues(t);
    param.setTargetAtTime(v, t, Math.max(0.001, inGlide.get() / 3));
}

inType.onChange = () => { osc.type = inType.get(); };
inFreq.onChange = inMul.onChange = () => glide(osc.frequency, Math.max(0, inFreq.get() * inMul.get()));
inDetune.onChange = () => glide(osc.detune, inDetune.get());

op.onDelete = () => { try { osc.stop(); osc.disconnect(); } catch (e) {} };

}
};






// **************************************************************
// 
// Ops.WebAudio.Mixer
// 
// **************************************************************

Ops.WebAudio.Mixer= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const inAudio0 = op.inObject("Audio In 0", null, "audioNode");
const inAudio1 = op.inObject("Audio In 1", null, "audioNode");
const inAudio2 = op.inObject("Audio In 2", null, "audioNode");
const inAudio3 = op.inObject("Audio In 3", null, "audioNode");
const inAudio4 = op.inObject("Audio In 4", null, "audioNode");
const inAudio5 = op.inObject("Audio In 5", null, "audioNode");
const inAudio6 = op.inObject("Audio In 6", null, "audioNode");
const inAudio7 = op.inObject("Audio In 7", null, "audioNode");

const inAudio0Gain = op.inFloatSlider("In 0 Gain", 1);
const inAudio1Gain = op.inFloatSlider("In 1 Gain", 1);
const inAudio2Gain = op.inFloatSlider("In 2 Gain", 1);
const inAudio3Gain = op.inFloatSlider("In 3 Gain", 1);
const inAudio4Gain = op.inFloatSlider("In 4 Gain", 1);
const inAudio5Gain = op.inFloatSlider("In 5 Gain", 1);
const inAudio6Gain = op.inFloatSlider("In 6 Gain", 1);
const inAudio7Gain = op.inFloatSlider("In 7 Gain", 1);

const inAudio0Pan = op.inFloat("In 0 Pan", 0);
const inAudio1Pan = op.inFloat("In 1 Pan", 0);
const inAudio2Pan = op.inFloat("In 2 Pan", 0);
const inAudio3Pan = op.inFloat("In 3 Pan", 0);
const inAudio4Pan = op.inFloat("In 4 Pan", 0);
const inAudio5Pan = op.inFloat("In 5 Pan", 0);
const inAudio6Pan = op.inFloat("In 6 Pan", 0);
const inAudio7Pan = op.inFloat("In 7 Pan", 0);
const inMasterGain = op.inFloatSlider("Output Gain", 1);
const audioOut = op.outObject("Audio Out", null, "audioNode");

const audioCtx = CABLES.WEBAUDIO.createAudioContext(op);
let useStereoPanner = !audioCtx.createPanner && audioCtx.createStereoPanner;
useStereoPanner = false;
const gain = audioCtx.createGain();
audioOut.set(gain);

const audioIns = [inAudio0, inAudio1, inAudio2, inAudio3, inAudio4, inAudio5, inAudio6, inAudio7];
const audioInGains = [inAudio0Gain, inAudio1Gain, inAudio2Gain, inAudio3Gain, inAudio4Gain, inAudio5Gain, inAudio6Gain, inAudio7Gain];
const audioInPans = [inAudio0Pan, inAudio1Pan, inAudio2Pan, inAudio3Pan, inAudio4Pan, inAudio5Pan, inAudio6Pan, inAudio7Pan];
op.setPortGroup("Audio Inputs", audioIns);
op.setPortGroup("Input", audioInGains);
op.setPortGroup("Panning", audioInPans);
op.setPortGroup("Output ", [inMasterGain]);
const oldAudioIns = audioIns.map(() =>
{
    return {
        "node": null,
        "isConnected": false
    };
});

audioInGains.forEach((port, index) =>
{
    port.gainNode = audioCtx.createGain();
    port.onChange = () => { return port.gainNode.gain.linearRampToValueAtTime((audioInGains[index].get() || 0), audioCtx.currentTime + 0.01); };
});

audioInPans.forEach((port, index) =>
{
    if (useStereoPanner)
    {
        port.panNode = audioCtx.createStereoPanner();
    }
    else
    {
        port.panNode = audioCtx.createPanner();
        port.panNode.panningModel = "equalpower";
    }

    port.panNode.connect(audioInGains[index].gainNode);

    port.onChange = () =>
    {
        const panning = CABLES.clamp(audioInPans[index].get(), -1, 1);
        if (useStereoPanner)
        {
            port.panNode.pan.linearRampToValueAtTime(panning, audioCtx.currentTime + 0.01);
        }
        else
        {
            port.panNode.positionX.linearRampToValueAtTime(panning, audioCtx.currentTime + 0.01);
            port.panNode.positionY.linearRampToValueAtTime(0, audioCtx.currentTime + 0.01);
            port.panNode.positionZ.linearRampToValueAtTime(1 - Math.abs(panning), audioCtx.currentTime + 0.01);
        }
    };
});

audioIns.forEach((port, index) =>
{
    port.onChange = () =>
    {
        const audioNode = audioIns[index].get();
        try
        {
            if (audioNode)
            {
                if (audioNode.connect)
                {
                    const bufferedNode = oldAudioIns[index];
                    bufferedNode.node = audioNode;
                    const gainNodePort = audioInGains[index].gainNode;
                    const panNodePort = audioInPans[index].panNode;

                    if (!bufferedNode.isConnected)
                    {
                        bufferedNode.node.connect(panNodePort);
                        gainNodePort.connect(gain);
                        bufferedNode.isConnected = true;
                    }
                }
            }
            else
            {
                const bufferedNode = oldAudioIns[index];
                const gainNodePort = audioInGains[index].gainNode;
                const panNodePort = audioInPans[index].panNode;

                if (bufferedNode.isConnected)
                {
                    bufferedNode.node.disconnect(panNodePort);
                    gainNodePort.disconnect(gain);
                    bufferedNode.isConnected = false;
                }
            }
        }
        catch (e)
        {
            op.log(e);
        }
    };

    port.audioInPortNr = index;
});

inMasterGain.onChange = () => { return gain.gain.linearRampToValueAtTime((inMasterGain.get() || 0), audioCtx.currentTime + 0.01); };

op.onDelete = () =>
{
    for (let i = 0; i < audioInPans.length; i += 1)
    {
        audioInPans[i].panNode.disconnect();
    }
};

}
};






// **************************************************************
// 
// Ops.WebAudio.Gain
// 
// **************************************************************

Ops.WebAudio.Gain= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const audioIn = op.inObject("audio in", null, "audioNode");
const gain = op.inFloatSlider("gain", 1);
const inMute = op.inBool("Mute", false);
const audioOut = op.outObject("audio out", null, "audioNode");

const audioCtx = CABLES.WEBAUDIO.createAudioContext(op);
const gainNode = audioContext.createGain();

gain.onChange = () =>
{
    if (inMute.get()) return;

    gainNode.gain.setValueAtTime(Number(gain.get()) || 0, audioCtx.currentTime);
};

inMute.onChange = () =>
{
    if (inMute.get())
    {
        gainNode.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.01);
    }
    else
    {
        gainNode.gain.linearRampToValueAtTime(Number(gain.get()) || 0, audioCtx.currentTime + 0.01);
    }
};
let oldAudioIn = null;

audioIn.onChange = function ()
{
    if (!audioIn.get())
    {
        if (oldAudioIn)
        {
            try
            {
                if (oldAudioIn.disconnect) oldAudioIn.disconnect(gainNode);
            }
            catch (e)
            {
                op.log(e);
            }
        }
        audioOut.set(null);
    }
    else
    {
        if (audioIn.get().connect) audioIn.get().connect(gainNode);
    }
    oldAudioIn = audioIn.get();
    audioOut.set(gainNode);
};

}
};






// **************************************************************
// 
// Ops.WebAudio.AudioPanner
// 
// **************************************************************

Ops.WebAudio.AudioPanner= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
function clamp(val, min, max)
{
    return Math.min(Math.max(val, min), max);
}

const audioIn = op.inObject("audio in", null, "audioNode");
const pan = op.inFloat("Pan", 0);
pan.onChange = updateGain;
const audioOut = op.outObject("audio out", null, "audioNode");

let audioContext = CABLES.WEBAUDIO.createAudioContext(op);

let isIOS = false;
let panNode = null;
if (audioContext.createStereoPanner)
{
    panNode = audioContext.createStereoPanner();
}
else
{
    panNode = audioContext.createPanner();
    panNode.panningModel = "equalpower";
    isIOS = true;
}

function updateGain()
{
    const panning = clamp(pan.get(), -1, 1);

    if (!isIOS) panNode.pan.setValueAtTime(panning, audioContext.currentTime);
    else
    {
        panNode.setPosition(panning, 0, 1 - Math.abs(panning));
    }
}

let oldAudioIn = null;

audioIn.onChange = function ()
{
    if (!audioIn.get())
    {
        if (oldAudioIn)
        {
            try
            {
                if (oldAudioIn.disconnect)
                {
                    oldAudioIn.disconnect(panNode);
                }
            }
            catch (e)
            {
                op.log(e);
            }
        }

        audioOut.set(null);
    }
    else
    {
        if (audioIn.get().connect)
        {
            audioIn.get().connect(panNode);
            audioOut.set(panNode);
        }
    }
    oldAudioIn = audioIn.get();
};

}
};






// **************************************************************
// 
// Ops.Anim.Smooth
// 
// **************************************************************

Ops.Anim.Smooth= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    exec = op.inTrigger("Update"),
    inMode = op.inBool("Separate inc/dec", false),
    inVal = op.inFloat("Value"),
    next = op.outTrigger("Next"),
    inDivisorUp = op.inFloat("Inc factor", 4),
    inDivisorDown = op.inFloat("Dec factor", 4),
    result = op.outNumber("Result", 0);

let val = 0;
let goal = 0;
let oldVal = 0;
let lastTrigger = 0;

op.toWorkPortsNeedToBeLinked(exec);

let divisorUp;
let divisorDown;
let divisor = 4;
let finished = true;

let selectIndex = 0;
const MODE_SINGLE = 0;
const MODE_UP_DOWN = 1;

onFilterChange();
getDivisors();

inMode.setUiAttribs({ "hidePort": true });

inDivisorUp.onChange = inDivisorDown.onChange = getDivisors;
inMode.onChange = onFilterChange;
update();

function onFilterChange()
{
    const selectedMode = inMode.get();
    if (!selectedMode) selectIndex = MODE_SINGLE;
    else selectIndex = MODE_UP_DOWN;

    if (selectIndex == MODE_SINGLE)
    {
        inDivisorDown.setUiAttribs({ "greyout": true });
        inDivisorUp.setUiAttribs({ "title": "Inc/Dec factor" });
    }
    else if (selectIndex == MODE_UP_DOWN)
    {
        inDivisorDown.setUiAttribs({ "greyout": false });
        inDivisorUp.setUiAttribs({ "title": "Inc factor" });
    }

    getDivisors();
    update();
}

function getDivisors()
{
    if (selectIndex == MODE_SINGLE)
    {
        divisorUp = inDivisorUp.get();
        divisorDown = inDivisorUp.get();
    }
    else if (selectIndex == MODE_UP_DOWN)
    {
        divisorUp = inDivisorUp.get();
        divisorDown = inDivisorDown.get();
    }

    if (divisorUp <= 0.2 || divisorUp != divisorUp) divisorUp = 0.2;
    if (divisorDown <= 0.2 || divisorDown != divisorDown) divisorDown = 0.2;
}

inVal.onChange = function ()
{
    finished = false;
    let oldGoal = goal;

    goal = inVal.get();
};

inDivisorUp.onChange = function ()
{
    getDivisors();
};

function update()
{
    let tm = 1;
    if (performance.now() - lastTrigger > 500 || lastTrigger === 0) val = inVal.get() || 0;
    else tm = (performance.now() - lastTrigger) / (performance.now() - lastTrigger);
    lastTrigger = performance.now();

    if (val != val) val = 0;

    if (divisor <= 0) divisor = 0.0001;

    const diff = goal - val;

    if (diff >= 0) val += (diff) / (divisorDown * tm);
    else val += (diff) / (divisorUp * tm);

    if (Math.abs(diff) < 0.00001) val = goal;

    if (divisor != divisor) val = 0;
    if (val != val || val == -Infinity || val == Infinity) val = inVal.get();

    if (oldVal != val)
    {
        result.set(val);
        oldVal = val;
    }

    if (val == goal && !finished)
    {
        finished = true;
        result.set(val);
    }
}

exec.onTriggered = function ()
{
    update();
    next.trigger();
};

}
};






// **************************************************************
// 
// Ops.WebAudio.Waveshaper
// 
// **************************************************************

Ops.WebAudio.Waveshaper= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
let audioContext = CABLES.WEBAUDIO.createAudioContext(op);

const inAudio = op.inObject("audio in", null, "audioNode");
const inDryWet = op.inFloatSlider("Dry/Wet", 1);
const inOversampling = op.inSwitch("Oversampling", ["none", "2x", "4x"], "4x");
const inDistortionAmount = op.inInt("Distortion Amount", 15);

const inWaveshapeArray = op.inArray("Waveshape Array In");
const inOutputGain = op.inFloatSlider("Output Gain", 0.5);

op.setPortGroup("Waveshape Settings", [inOversampling, inDistortionAmount, inWaveshapeArray]);
const audioOut = op.outObject("audio out", null, "audioNode");
const outCurve = op.outArray("Curve Out");
const outCurveLength = op.outNumber("Curve Length");

// * webaudio nodes * //
const inputNode = audioContext.createGain();
const dryNode = audioContext.createGain();
const wetNode = audioContext.createGain();
const outputNode = audioContext.createGain();
wetNode.gain.value = parseFloat(inDryWet.get());
dryNode.gain.value = 1.0 - parseFloat(inDryWet.get());

const waveshaperNode = audioContext.createWaveShaper();

function makeDefaultDistortionCurve(amount)
{
    let n_samples = 256, curve = new Float32Array(n_samples);
    for (let i = 0; i < n_samples; ++i)
    {
        // normalize [-1,1];
        let x = i * 2 / n_samples - 1;
        // transfer function
        curve[i] = (Math.PI + amount) * x / (Math.PI + amount * Math.abs(x));
    }
    return curve;
}

waveshaperNode.curve = makeDefaultDistortionCurve(400);
waveshaperNode.oversample = inOversampling.get();
outCurve.set(waveshaperNode.curve);
outCurve.set(waveshaperNode.curve.length);
inputNode.connect(dryNode);
inputNode.connect(waveshaperNode);

dryNode.connect(outputNode);
waveshaperNode.connect(wetNode);

wetNode.connect(outputNode);

changeDistortion();

function changeDistortion()
{
    if (inWaveshapeArray.get())
    {
        inDistortionAmount.setUiAttribs({ "greyout": true });
        waveshaperNode.curve = Float32Array.from(inWaveshapeArray.get());
    }
    else
    {
        inDistortionAmount.setUiAttribs({ "greyout": false });
        if (inDistortionAmount.get() < 0)
        {
            op.setUiError("distAmountOutOfRange", "The minimum amount of possible distortion is 0. Choosing values lower than 0 will set them to 0.", 1);
        }
        else
        {
            op.setUiError("distAmountOutOfRange", null);
        }
        waveshaperNode.curve = makeDefaultDistortionCurve(Math.max(0, inDistortionAmount.get()));
    }

    outCurve.set(Array.from(waveshaperNode.curve));
    outCurveLength.set(waveshaperNode.curve.length);
}

// * onChange handlers * //
inDryWet.onChange = () =>
{
    wetNode.gain.linearRampToValueAtTime(Number(inDryWet.get()), audioContext.currentTime + 0.01);
    dryNode.gain.linearRampToValueAtTime((1 - Number(inDryWet.get())), audioContext.currentTime + 0.01);
};

inWaveshapeArray.onChange = inDistortionAmount.onChange = changeDistortion;

inOversampling.onChange = updateOversampling;

function updateOversampling()
{
    waveshaperNode.oversample = inOversampling.get();
}

inOutputGain.onChange = updateGain;

function updateGain()
{
    outputNode.gain.linearRampToValueAtTime(Number(inOutputGain.get()), audioContext.currentTime + 0.01);
}

let oldAudioIn = null;
inAudio.onChange = function ()
{
    if (!inAudio.get())
    {
        if (oldAudioIn)
        {
            try
            {
                if (oldAudioIn.disconnect)
                {
                    oldAudioIn.disconnect(inputNode);
                }
            }
            catch (e)
            {
                op.log(e);
            }
        }

        audioOut.set(null);
    }
    else
    {
        if (inAudio.get().connect)
        {
            inAudio.get().connect(inputNode);
            audioOut.set(outputNode);
            updateGain();
            updateOversampling();
        }
    }
    oldAudioIn = inAudio.get();
};

}
};






// **************************************************************
// 
// Ops.WebAudio.AudioOutput_v2
// 
// **************************************************************

Ops.WebAudio.AudioOutput_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    inAudio = op.inObject("Audio In", null, "audioNode"),
    inGain = op.inFloatSlider("Volume", 1),
    inMute = op.inBool("Mute", false),
    inShowSusp = op.inBool("Show Audio Suspended Button", true),
    outVol = op.outNumber("Current Volume", 0),
    outChannels = op.outNumber("Number Of Channels"),
    outState = op.outString("Context State", "unknown");

op.setPortGroup("Volume Settings", [inMute, inGain]);

let isSuspended = false;
let audioCtx = CABLES.WEBAUDIO.createAudioContext(op);
let gainNode = audioCtx.createGain();
const destinationNode = audioCtx.destination;
let oldAudioIn = null;
let connectedToOut = false;

inMute.onChange = () =>
{
    mute(inMute.get());
    updateStateError();
};

inGain.onChange = setVolume;
op.onMasterVolumeChanged = setVolume;

let pauseId = op.patch.on("pause", setVolume);
let resumeId = op.patch.on("resume", setVolume);

audioCtx.addEventListener("statechange", updateStateError);
inShowSusp.onChange = updateAudioStateButton;

updateStateError();
updateAudioStateButton();

op.onDelete = () =>
{
    audioCtx.removeEventListener("statechange", updateStateError);
    if (gainNode) gainNode.disconnect();
    gainNode = null;
    if (CABLES.interActionNeededButton) CABLES.interActionNeededButton.remove("audiosuspended");
    if (pauseId) op.patch.off(pauseId);
    if (resumeId) op.patch.off(resumeId);
};

inAudio.onChange = function ()
{
    op.setUiError("multipleInputs", null);
    if (oldAudioIn)
    {
        try
        {
            if (oldAudioIn.disconnect)
            {
                oldAudioIn.disconnect(gainNode);
            }
        }
        catch (e)
        {
            op.logError(e);
        }
    }

    if (connectedToOut)
    {
        if (gainNode)
        {
            gainNode.disconnect(destinationNode);
        }
        connectedToOut = false;
    }

    if (inAudio.get())
    {
        if (inAudio.links.length > 1) op.setUiError("multipleInputs", "You have connected multiple inputs. It is possible that you experience unexpected behaviour. Please use a Mixer op to connect multiple audio streams.", 1);
        else op.setUiError("multipleInputs", null);

        if (inAudio.get().connect)
        {
            inAudio.get().connect(gainNode);
        }
    }

    oldAudioIn = inAudio.get();

    if (!connectedToOut)
    {
        if (gainNode)
        {
            gainNode.connect(destinationNode);
        }
        connectedToOut = true;
    }

    if (audioCtx && audioCtx.destination)
    {
        outChannels.set(audioCtx.destination.maxChannelCount);
    }
    else
    {
        outChannels.set(0);
    }

    setVolume();
};

function setVolume()
{
    const masterVolume = op.patch.config.masterVolume || 0;

    let volume = inGain.get() * masterVolume;
    if (op.patch._paused || inMute.get()) volume = 0;
    volume = CABLES.clamp(volume, 0, 1);

    if (!gainNode) op.logError("gainNode undefined");
    if (gainNode) gainNode.gain.linearRampToValueAtTime(volume, audioCtx.currentTime + 0.05);

    outVol.set(volume);
}

function mute(b)
{
    if (b)
    {
        if (audioCtx.state === "suspended")
        { // make sure that when audio context is suspended node will also be muted
            // this prevents the initial short sound burst being heard when context is suspended
            // and started from user interaction
            // also note, we have to cancel the already scheduled values as we have no influence over
            // the order in which onchange handlers are executed

            if (gainNode)
            {
                gainNode.gain.cancelScheduledValues(audioCtx.currentTime);
                gainNode.gain.value = 0;
                gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
            }

            outVol.set(0);

            return;
        }
    }

    setVolume();
}

function updateStateError()
{
    outState.set(audioCtx.state);
    // op.logVerbose("audioCtx.state change", audioCtx.state);

    op.setUiError("ctxSusp", null);
    if (audioCtx.state == "suspended")
    {
        const errorText = "Your Browser suspended audio context, use playButton op to play audio after a user interaction";
        let level = 1;
        if (inMute.get()) level = 0;
        op.setUiError("ctxSusp", errorText, level);
    }

    updateAudioStateButton();
}

function updateAudioStateButton()
{
    if (audioCtx.state == "suspended")
    {
        mute(true);
        if (inShowSusp.get())
        {
            isSuspended = true;

            if (CABLES.interActionNeededButton)
            {
                CABLES.interActionNeededButton.add(op.patch, "audiosuspended", () =>
                {
                    if (audioCtx && audioCtx.state == "suspended")
                    {
                        audioCtx.resume();
                        if (CABLES.interActionNeededButton) CABLES.interActionNeededButton.remove("audiosuspended");
                    }
                });
            }
        }
        else
        {
            if (CABLES.interActionNeededButton) CABLES.interActionNeededButton.remove("audiosuspended");
        }
    }
    else
    {
        if (CABLES.interActionNeededButton) CABLES.interActionNeededButton.remove("audiosuspended");

        if (isSuspended) setVolume();
    }
}

}
};






// **************************************************************
// 
// Ops.Ui.Area
// 
// **************************************************************

Ops.Ui.Area= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    inTitle = op.inString("Title", ""),
    inDelete = op.inTriggerButton("Delete");

inTitle.setUiAttribs({ "hidePort": true });
inDelete.setUiAttribs({ "hidePort": true });

op.setUiAttrib({ "hasArea": true });

op.init =
    inTitle.onChange =
    op.onLoaded = update;

update();

function update()
{
    if (CABLES.UI)
    {
        gui.savedState.setUnSaved("areaOp", op.getSubPatch());
        op.setUiAttribs(
            {
                "comment_title": inTitle.get() || " "
            });

        op.name = inTitle.get();
    }
}

inDelete.onTriggered = () =>
{
    op.patch.deleteOp(op.id);
};

}
};






// **************************************************************
// 
// Ops.Gl.Textures.WebcamTexture_v5
// 
// **************************************************************

Ops.Gl.Textures.WebcamTexture_v5= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"texcopy_frag":"UNI sampler2D tex;\nIN vec2 texCoord;\n\n\nvoid main()\n{\n    vec2 tc=vec2(texCoord.x,texCoord.y);\n\n    #ifdef FLIPX\n        tc.x=1.0-texCoord.x;\n    #endif\n    #ifdef FLIPY\n        tc.y=1.0-texCoord.y;\n    #endif\n    outColor=texture(tex,tc);\n}",};
const
    inTrigger = op.inTrigger("Render"),
    inActive = op.inBool("Active", true),
    inGenTex = op.inBool("Generate Texture", true),
    inInputDevices = op.inDropDown("Webcam Input", ["Default"], "Default"),
    inWidth = op.inInt("Requested Width", 1280),
    inHeight = op.inInt("Requested Height", 720),

    flipX = op.inBool("Flip X", false),
    flipY = op.inBool("Flip Y", false),

    inAsDOM = op.inBool("Show HTML Element", false),
    inCss = op.inStringEditor("CSS", "z-index:99999;\nposition:absolute;\n", "inline-css"),
    htmlFlipX = op.inBool("Element Flip X", false),
    htmlFlipY = op.inBool("Element Flip Y", false),

    next = op.outTrigger("Next"),
    textureOut = op.outTexture("Texture"),

    outRatio = op.outNumber("Ratio"),
    available = op.outBoolNum("Available"),
    outWidth = op.outNumber("Size Width"),
    outHeight = op.outNumber("Size Height"),
    outError = op.outString("Error"),
    outElement = op.outObject("HTML Element", null, "element"),
    outDevices = op.outArray("Available devices"),
    outSelectedDevice = op.outString("Active device"),
    outUpdate = op.outTrigger("Texture updated");

op.setPortGroup("Camera", [inInputDevices, inWidth, inHeight]);
op.setPortGroup("Texture", [flipX, flipY]);
op.setPortGroup("Video Element", [inAsDOM, inCss, htmlFlipX, htmlFlipY]);

op.toWorkPortsNeedToBeLinked(inTrigger);

const START_DELAY_MS = 50;
const RETRY_DELAY_MS = 500;
const MAX_RETRIES = 3;
const DEFAULT_DEVICE = "Default";

const cgl = op.patch.cgl;
const emptyTexture = CGL.Texture.getEmptyTexture(cgl);
const videoElement = document.createElement("video");

videoElement.setAttribute("id", "webcam" + op.id);
videoElement.setAttribute("autoplay", "");
videoElement.setAttribute("muted", "");
videoElement.setAttribute("playsinline", "");
videoElement.muted = true;
op.patch.cgl.canvas.parentElement.parentElement.appendChild(videoElement);

let tex = null;
let tc = null;
let loadingId = null;
let currentStream = null;
let camInputDevices = [];
let startTimeout = null;
let session = 0;
let retries = 0;
let hasError = false;
let active = false;
let deleting = false;
let permissionStatus = null;

textureOut.setRef(emptyTexture);

flipX.onChange =
    flipY.onChange = initCopyShader;

inInputDevices.onChange =
    inWidth.onChange =
    inHeight.onChange = startWebcam;
htmlFlipX.onChange = htmlFlipY.onChange = flipVideoElement;
inAsDOM.onChange = inCss.onChange = updateStyle;
inGenTex.onChange = playCam;

inActive.onChange = () =>
{
    if (inActive.get()) startWebcam();
    else stopStream();
};

initTexture();
updateStyle();

op.on("loadedValueSet", startWebcam);
if (navigator.mediaDevices) navigator.mediaDevices.addEventListener("devicechange", onDeviceChange);
if (navigator.permissions)
{
    navigator.permissions.query({ "name": "camera" })
        .then((status) =>
        {
            if (deleting) return;
            permissionStatus = status;
            permissionStatus.addEventListener("change", onPermissionChange);
        })
        .catch(() => {});
}

startWebcam();

op.onDelete = () =>
{
    deleting = true;
    if (navigator.mediaDevices) navigator.mediaDevices.removeEventListener("devicechange", onDeviceChange);
    if (permissionStatus) permissionStatus.removeEventListener("change", onPermissionChange);
    permissionStatus = null;
    stopStream();
    videoElement.remove();
    outElement.setRef(null);
    textureOut.setRef(emptyTexture);
    if (tc) tc.dispose();
    tc = null;
    if (tex) tex.delete();
    tex = null;
};

function initCopyShader()
{
    if (!tc) tc = new CGL.CopyTexture(cgl, "webcamFlippedTexture", { "shader": attachments.texcopy_frag });
    tc.bgShader.toggleDefine("FLIPX", flipX.get());
    tc.bgShader.toggleDefine("FLIPY", !flipY.get());
}

function initTexture()
{
    if (tex) tex.delete();
    tex = new CGL.Texture(cgl, { "name": "webcam" });
    tex.setSize(videoElement.videoWidth, videoElement.videoHeight);
}

function updateStyle()
{
    if (!inAsDOM.get()) videoElement.setAttribute("style", "display:none;");
    else videoElement.setAttribute("style", inCss.get());

    inCss.setUiAttribs({ "greyout": !inAsDOM.get() });
    htmlFlipX.setUiAttribs({ "greyout": !inAsDOM.get() });
    htmlFlipY.setUiAttribs({ "greyout": !inAsDOM.get() });
}

function flipVideoElement()
{
    if (htmlFlipX.get() && !htmlFlipY.get()) videoElement.style.transform = "scaleX(-1)";
    else if (!htmlFlipX.get() && htmlFlipY.get()) videoElement.style.transform = "scaleY(-1)";
    else if (htmlFlipX.get() && htmlFlipY.get()) videoElement.style.transform = "scale(-1, -1)";
    else videoElement.style.transform = "unset";
}

function playCam()
{
    if (!currentStream) return;
    active = inGenTex.get();
    if (active) videoElement.play().catch(() => {});
    else videoElement.pause();
}

function updateTexture()
{
    cgl.gl.bindTexture(cgl.gl.TEXTURE_2D, tex.tex);
    cgl.gl.texImage2D(cgl.gl.TEXTURE_2D, 0, cgl.gl.RGBA, cgl.gl.RGBA, cgl.gl.UNSIGNED_BYTE, videoElement);
    cgl.gl.bindTexture(cgl.gl.TEXTURE_2D, null);

    if (!tc) initCopyShader();
    textureOut.setRef(tc.copy(tex));
}

function finishLoading()
{
    if (loadingId) cgl.patch.loading.finished(loadingId);
    loadingId = null;
}

function stopTracks(stream)
{
    stream.getTracks().forEach((track) => { track.stop(); });
}

function stopStream()
{
    session++;
    clearTimeout(startTimeout);
    finishLoading();
    active = false;
    available.set(false);

    videoElement.onloadedmetadata = null;
    if (currentStream) stopTracks(currentStream);
    currentStream = null;

    videoElement.pause();
    videoElement.srcObject = null;
    videoElement.removeAttribute("src");
    videoElement.load();
}

function startWebcam()
{
    stopStream();
    if (deleting || !inActive.get()) return;
    retries = 0;
    startTimeout = setTimeout(openCam, START_DELAY_MS);
}

function findDevice(label)
{
    if (!label || label === DEFAULT_DEVICE || label === "...") return null;
    const device = camInputDevices.find((d) => { return d.label === label; });
    if (device) return device;
    return camInputDevices[label] || null;
}

function getCamConstraints()
{
    const constr = { "audio": false, "video": {} };
    const device = findDevice(inInputDevices.get()) || camInputDevices[0];
    if (device && device.deviceId) constr.video.deviceId = { "exact": device.deviceId };

    const width = { "min": 640 };
    const height = { "min": 480 };
    if (inWidth.get()) width.ideal = inWidth.get();
    if (inHeight.get()) height.ideal = inHeight.get();
    constr.video.width = width;
    constr.video.height = height;

    return constr;
}

function updateDeviceList()
{
    return navigator.mediaDevices.enumerateDevices()
        .then((devices) =>
        {
            camInputDevices = devices.filter((device) => { return device.kind === "videoinput"; });
            const values = camInputDevices.map((d, idx) => { return d.label || idx; });
            values.unshift(DEFAULT_DEVICE);
            inInputDevices.uiAttribs.values = values;
            outDevices.set(values);
            op.refreshParams();
        })
        .catch(() => {});
}

function openCam()
{
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
    {
        showError({ "name": "NotSupportedError", "message": "webcam access is not available" });
        return;
    }

    const mySession = session;
    const constr = getCamConstraints();
    finishLoading();
    loadingId = cgl.patch.loading.start("Webcam", "", op);

    navigator.mediaDevices.getUserMedia(constr)
        .catch((error) =>
        {
            if ((error.name == "NotFoundError" || error.name == "OverconstrainedError") && constr.video.deviceId)
            {
                delete constr.video.deviceId;
                return navigator.mediaDevices.getUserMedia(constr);
            }
            throw error;
        })
        .then((stream) =>
        {
            if (mySession != session)
            {
                stopTracks(stream);
                return;
            }
            currentStream = stream;
            return updateDeviceList().then(() =>
            {
                if (mySession != session) return;
                const wanted = findDevice(inInputDevices.get());
                if (!constr.video.deviceId && wanted && wanted.deviceId) return startWebcam();
                camInitComplete(stream, mySession);
            });
        })
        .catch((error) =>
        {
            if (mySession != session) return;
            finishLoading();
            if (error.name == "NotReadableError" && retries < MAX_RETRIES)
            {
                retries++;
                startTimeout = setTimeout(openCam, RETRY_DELAY_MS);
                return;
            }
            showError(error);
        });
}

function camInitComplete(stream, mySession)
{
    videoElement.onloadedmetadata = () =>
    {
        if (mySession != session) return;
        const track = stream.getVideoTracks()[0];
        const settings = track.getSettings();
        const w = settings.width || videoElement.videoWidth || inWidth.get();
        const h = settings.height || videoElement.videoHeight || inHeight.get();

        outSelectedDevice.set(track.label);
        outHeight.set(h);
        outWidth.set(w);
        outRatio.set(settings.aspectRatio || w / h);

        hasError = false;
        retries = 0;
        outError.set("");
        op.setUiError("webcam", null);

        videoElement.setAttribute("width", w);
        videoElement.setAttribute("height", h);
        outElement.setRef(videoElement);

        tex.setSize(w, h);
        finishLoading();

        available.set(true);
        playCam();
    };
    videoElement.srcObject = stream;
}

function showError(error)
{
    hasError = true;
    outError.set(error.name + ": " + error.message);
    if (error.name == "NotFoundError") op.setUiError("webcam", "No webcam found", 1);
    else op.setUiError("webcam", error.name + ": " + error.message, 1);
}

function streamEnded()
{
    if (!currentStream) return false;
    const track = currentStream.getVideoTracks()[0];
    return !track || track.readyState == "ended";
}

function onDeviceChange()
{
    if (deleting || !inActive.get()) return;
    updateDeviceList();
    if (hasError || streamEnded()) startWebcam();
}

function onPermissionChange()
{
    if (deleting || !inActive.get()) return;
    if (permissionStatus.state == "granted" && hasError) startWebcam();
}

inTrigger.onTriggered = () =>
{
    if (active && currentStream && inActive.get())
    {
        updateTexture();
        outUpdate.trigger();
    }

    next.trigger();
};

}
};






// **************************************************************
// 
// Ops.Local.Audio.GlideFilter
// 
// **************************************************************

Ops.Local.Audio.GlideFilter= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
// A Web Audio filter whose cutoff and Q glide (setTargetAtTime) instead of
// jumping. cables' BiquadFilter_v2 sets each new value instantly; with a
// resonant lowpass that's swept by a hand at camera rate, a big jump (a hand
// reappearing, a frame hitch) makes the filter ring at ~14x normal level --
// a blast of static. Measured offline: stepped 400<->6000 Hz at Q 9 peaked
// 14.3, the same moves glided at 30 ms peaked 1.74, the same as steady.
const
    inAudio = op.inObject("Audio In", null, "audioNode"),
    inType = op.inSwitch("Type", ["lowpass", "highpass", "bandpass"], "lowpass"),
    inFreq = op.inFloat("Frequency", 2000),
    inQ = op.inFloat("Q", 1),
    inGlide = op.inFloat("Glide (s)", 0.03),
    outAudio = op.outObject("Audio Out", null, "audioNode");

const audioCtx = CABLES.WEBAUDIO.createAudioContext(op);
const filter = audioCtx.createBiquadFilter();
filter.type = inType.get();
outAudio.set(filter);
let oldIn = null;

function glide(param, v, lo, hi)
{
    if (!isFinite(v)) return;
    v = Math.min(hi, Math.max(lo, v));
    const t = audioCtx.currentTime;
    param.cancelScheduledValues(t);
    param.setTargetAtTime(v, t, Math.max(0.005, inGlide.get()));
}

inType.onChange = () => { filter.type = inType.get(); };
inFreq.onChange = () => glide(filter.frequency, inFreq.get(), 20, audioCtx.sampleRate / 2 - 100);
inQ.onChange = () => glide(filter.Q, inQ.get(), 0.0001, 30);
inAudio.onChange = () =>
{
    if (oldIn && oldIn.disconnect) try { oldIn.disconnect(filter); } catch (e) {}
    const a = inAudio.get();
    if (a && a.connect) a.connect(filter);
    oldIn = a;
};
op.onDelete = () => { try { filter.disconnect(); } catch (e) {} };

}
};






// **************************************************************
// 
// Ops.Local.Audio.LeapReverb
// 
// **************************************************************

Ops.Local.Audio.LeapReverb= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"worklet":"// The shared effect from v1's \\leapFx, run on the audio thread:\n//   wet = FreeVerb2(inL, inR, mix 1, room 0.85, damp 0.4)\n//   wet = wet + CombL(wet, 0.375 s, decay 3 s) * 0.3\n//   out = wet * mix\n// The reverb is a port of SuperCollider's own FreeVerb2_next (ReverbUGens.cpp),\n// not textbook Freeverb: SC sums the input to mono, has no x3 wet gain, keeps\n// the delay lengths in samples whatever the sample rate, and its damping and\n// allpass stages read the previous sample's tap. Checked against an NRT render\n// by test/compare_sc.py.\n\nconst COMBS_L = [1617, 1557, 1491, 1422, 1277, 1116, 1188, 1356];\nconst COMBS_R = [1640, 1580, 1514, 1445, 1300, 1139, 1211, 1379];\nconst ALLPASS_L = [556, 441, 341, 225];\nconst ALLPASS_R = [579, 464, 364, 248];\n\nclass Side {\n  constructor(combs, allpasses) {\n    this.combs = combs.map(n => ({ buf: new Float32Array(n), i: 0, tap: 0, store: 0 }));\n    this.aps = allpasses.map(n => ({ buf: new Float32Array(n), i: 0, tap: 0 }));\n  }\n\n  run(x, feedback, damp) {\n    let sum = 0;\n    for (const c of this.combs) {\n      if (++c.i === c.buf.length) c.i = 0;\n      const t = c.buf[c.i];\n      c.store = (1 - damp) * c.tap + damp * c.store;\n      c.buf[c.i] = x + feedback * c.store;\n      c.tap = t;\n      sum += t;\n    }\n    let y = sum;\n    for (const a of this.aps) {\n      if (++a.i === a.buf.length) a.i = 0;\n      const t = a.buf[a.i];\n      a.buf[a.i] = 0.5 * a.tap + y;\n      a.tap = t;\n      y = t - y;\n    }\n    return y;\n  }\n}\n\nclass Echo {\n  // CombL with a fixed delay: y[n] = x[n-d] + fb * y[n-d]\n  constructor(n, fb) { this.buf = new Float32Array(n); this.i = 0; this.fb = fb; }\n  run(x) {\n    const y = this.buf[this.i];\n    this.buf[this.i] = x + this.fb * y;\n    if (++this.i === this.buf.length) this.i = 0;\n    return y;\n  }\n}\n\nclass LeapFx extends AudioWorkletProcessor {\n  static get parameterDescriptors() {\n    return [{ name: 'mix', defaultValue: 0.3, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];\n  }\n\n  constructor(options) {\n    super();\n    const o = options.processorOptions || {};\n    const room = o.room ?? 0.85, damp = o.damp ?? 0.4;\n    this.feedback = 0.7 + 0.28 * room;\n    this.damp = 0.4 * damp;\n    this.left = new Side(COMBS_L, ALLPASS_L);\n    this.right = new Side(COMBS_R, ALLPASS_R);\n    const delay = 0.375, decay = 3;\n    const fb = Math.pow(0.001, delay / decay);\n    this.echoL = new Echo(Math.round(delay * sampleRate), fb);\n    this.echoR = new Echo(Math.round(delay * sampleRate), fb);\n  }\n\n  process(inputs, outputs, params) {\n    const input = inputs[0], out = outputs[0];\n    const inL = input[0], inR = input[1] || input[0];\n    const outL = out[0], outR = out[1];\n    const mix = params.mix[0];\n    const { feedback, damp } = this;\n    for (let s = 0; s < outL.length; s++) {\n      const x = inL ? 0.015 * (inL[s] + inR[s]) : 0;\n      let l = this.left.run(x, feedback, damp);\n      let r = this.right.run(x, feedback, damp);\n      l += this.echoL.run(l) * 0.3;\n      r += this.echoR.run(r) * 0.3;\n      outL[s] = l * mix;\n      outR[s] = r * mix;\n    }\n    return true;\n  }\n}\n\nregisterProcessor('leap-fx', LeapFx);\n",};
// The website instrument's reverb (finalanimal.com/instrument, fx-worklet.js):
// a port of SuperCollider's FreeVerb2 (room 0.85, damp 0.4) plus v1's 375 ms
// echo, running as an AudioWorklet. Dry passes straight through; the reverb is
// added on top, scaled by "Reverb Amount" (v1's mix).
// It replaces cables' Convolver_v2 here: in this patch Chrome's convolution
// engine twice jumped to ~700x its input for a second or so (measured with
// analysers on every stage, 2026-12-06), which was the blast of static.
const
    inAudio = op.inObject("Audio In", null, "audioNode"),
    inMix = op.inFloatSlider("Reverb Amount", 0.3),
    outAudio = op.outObject("Audio Out", null, "audioNode");

const audioCtx = CABLES.WEBAUDIO.createAudioContext(op);
const input = audioCtx.createGain();
const output = audioCtx.createGain();
input.connect(output);                 // dry
outAudio.set(output);
let fx = null, oldIn = null;

// the worklet code is this op's attachment "worklet"; each context needs it once
audioCtx.__leapFxModule = audioCtx.__leapFxModule ||
    audioCtx.audioWorklet.addModule(URL.createObjectURL(new Blob([attachments.worklet], { "type": "application/javascript" })));
audioCtx.__leapFxModule.then(() =>
{
    fx = new AudioWorkletNode(audioCtx, "leap-fx", { "numberOfInputs": 1, "numberOfOutputs": 1, "outputChannelCount": [2] });
    input.connect(fx).connect(output);
    setMix();
}).catch((e) => op.setUiError("worklet", "reverb could not start: " + e.message, 2));

function setMix()
{
    if (!fx) return;
    const v = Math.min(1, Math.max(0, Number(inMix.get()) || 0));
    const p = fx.parameters.get("mix");
    p.cancelScheduledValues(audioCtx.currentTime);
    p.setTargetAtTime(v, audioCtx.currentTime, 0.3 / Math.log(1000));   // v1's mix.lag(0.3)
}
inMix.onChange = setMix;

inAudio.onChange = () =>
{
    if (oldIn && oldIn.disconnect) try { oldIn.disconnect(input); } catch (e) {}
    const a = inAudio.get();
    if (a && a.connect) a.connect(input);
    oldIn = a;
};
op.onDelete = () => { try { output.disconnect(); if (fx) fx.disconnect(); } catch (e) {} };

}
};






// **************************************************************
// 
// Ops.Math.Compare.GreaterThan
// 
// **************************************************************

Ops.Math.Compare.GreaterThan= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    number1 = op.inFloat("number1"),
    number2 = op.inFloat("number2"),
    result = op.outBoolNum("result");

op.setUiAttribs({ "mathTitle": true });

number1.onChange = number2.onChange = exec;

function exec()
{
    result.set(number1.get() > number2.get());
}

}
};






// **************************************************************
// 
// Ops.Math.Compare.LessThan
// 
// **************************************************************

Ops.Math.Compare.LessThan= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const number1 = op.inFloat("number1");
const number2 = op.inFloat("number2");
const result = op.outBoolNum("result");

op.setUiAttribs({ "mathTitle": true });

number1.onChange = exec;
number2.onChange = exec;
exec();

function exec()
{
    result.set(number1.get() < number2.get());
}

}
};






// **************************************************************
// 
// Ops.String.StringEquals_v2
// 
// **************************************************************

Ops.String.StringEquals_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    str1 = op.inString("String 1"),
    str2 = op.inString("String 2"),
    result = op.outBoolNum("Result");

str1.onChange =
str2.onChange = update;
update();
op.setUiAttribs({ "mathTitle": true });

function update()
{
    result.set(str1.get() == str2.get());
}

}
};






// **************************************************************
// 
// Ops.Boolean.BoolToNumber_v2
// 
// **************************************************************

Ops.Boolean.BoolToNumber_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    useValue1Port = op.inBool("Use Value 1", false),
    value0port = op.inFloat("Value 0", 0),
    value1port = op.inFloat("Value 1", 1),
    outValuePort = op.outNumber("Out Value", 0);

value0port.onChange =
    value1port.onChange =
    useValue1Port.onChange = setOutput;

function setOutput()
{
    const useValue1 = useValue1Port.get();

    if (useValue1)
    {
        outValuePort.set(value1port.get());
    }
    else
    {
        outValuePort.set(value0port.get());
    }
}

}
};






// **************************************************************
// 
// Ops.Array.SwitchArray
// 
// **************************************************************

Ops.Array.SwitchArray= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
let idx = op.inInt("Index");
let valuePorts = [];
let result = op.outArray("Result");

idx.onChange =
idx.onLinkChanged = update;
op.on("init", update);

for (let i = 0; i < 10; i++)
{
    let p = op.inArray("Array " + i);
    valuePorts.push(p);
    p.onChange = update;
    p.onLinkChanged = update;
}

function update()
{
    if (idx.get() >= 0 && valuePorts[idx.get()] && valuePorts[idx.get()].isLinked())
    {
        result.setRef(valuePorts[idx.get()].get());
    }
    else
        result.setRef([]);
}


/* minimalcore:start */
function updateUi()
{
  if(!CABLES.UI)return;
  for (let i = 0; i < valuePorts.length; i++) valuePorts[i].setUiAttribs({arrow:i==idx.get()})
}
idx.on("change",updateUi);
updateUi();
/* minimalcore:end */


}
};






// **************************************************************
// 
// Ops.Array.GateArray_v2
// 
// **************************************************************

Ops.Array.GateArray_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    arrayIn = op.inArray("Array in"),
    passThrough = op.inBool("Pass Through", true),
    inIfNull = op.inSwitch("When False", ["keep last array", "null"], "keep last array"),
    arrayOut = op.outArray("Array Out");

let oldArr = null;

function copyArray(source)
{
    if (!source) return null;
    const dest = [];
    dest.length = source.length;
    for (let i = 0; i < source.length; i++)
        dest[i] = source[i];

    return dest;
}

inIfNull.onChange =
    arrayIn.onChange =
    passThrough.onChange =
    function ()
    {
        if (passThrough.get())
        {
            oldArr = copyArray(arrayIn.get());
            arrayOut.setRef(oldArr);
        }
        else
        {
            if (inIfNull.get() == "null") arrayOut.setRef(null);
        }
    };

}
};






// **************************************************************
// 
// Ops.Boolean.DelayBooleanSimple
// 
// **************************************************************

Ops.Boolean.DelayBooleanSimple= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    val = op.inFloat("Value"),
    delTrue = op.inFloat("Delay True", 1),
    delFalse = op.inFloat("Delay False", 1),
    outVal = op.outBoolNum("Out Value");

let timeout = -1;

val.onChange =
    delFalse.onChange =
    delTrue.onChange = update;

function update()
{
    clearTimeout(timeout);
    let v = val.get();

    let delay = 1;
    if (v) delay = delTrue.get() * 1000;
    else delay = delFalse.get() * 1000;

    timeout = setTimeout(function ()
    {
        outVal.set(v);
    }, delay);
}

}
};






// **************************************************************
// 
// Ops.Gl.ImageCompose.ImageCompose_v4
// 
// **************************************************************

Ops.Gl.ImageCompose.ImageCompose_v4= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"imgcomp_frag":"IN vec2 texCoord;\nUNI vec4 bgColor;\nUNI sampler2D tex;\n#ifdef USE_UVTEX\nUNI sampler2D UVTex;\n#endif\n\nvoid main()\n{\n\n    #ifndef USE_TEX\n        outColor=bgColor;\n    #endif\n    #ifdef USE_TEX\n        #ifndef USE_UVTEX\n        outColor=texture(tex,texCoord);\n        #else\n        outColor=texture(tex,texture(UVTex,texCoord).xy);\n        #endif\n    #endif\n\n\n\n}\n",};
const
    cgl = op.patch.cgl,
    render = op.inTrigger("Render"),
    inTex = op.inTexture("Base Texture"),
    inUVTex = op.inTexture("UV Texture"),
    inSize = op.inSwitch("Size", ["Auto", "Canvas", "Manual"], "Auto"),
    width = op.inInt("Width", 640),
    height = op.inInt("Height", 480),
    inFilter = op.inSwitch("Filter", ["nearest", "linear", "mipmap"], "linear"),
    inWrap = op.inDropDown("Wrap", ["clamp to edge", "repeat", "mirrored repeat"], "repeat"),
    aniso = op.inSwitch("Anisotropic", ["0", "1", "2", "4", "8", "16"], "0"),

    inPixelFormat = op.inDropDown("Pixel Format", CGL.Texture.PIXELFORMATS, CGL.Texture.PFORMATSTR_RGBA8UB),

    inClear = op.inBool("Clear", true),
    r = op.inFloatSlider("R", 0),
    g = op.inFloatSlider("G", 0),
    b = op.inFloatSlider("B", 0),
    a = op.inFloatSlider("A", 0),

    trigger = op.outTrigger("Next"),
    texOut = op.outTexture("texture_out", CGL.Texture.getEmptyTexture(cgl)),
    outRatio = op.outNumber("Aspect Ratio"),
    outWidth = op.outNumber("Texture Width"),
    outHeight = op.outNumber("Texture Height");

op.setPortGroup("Texture Size", [inSize, width, height]);
op.setPortGroup("Texture Parameters", [inWrap, aniso, inFilter, inPixelFormat]);

r.setUiAttribs({ "colorPick": true });
op.setPortGroup("Color", [r, g, b, a, inClear]);

op.toWorkPortsNeedToBeLinked(render);

const prevViewPort = [0, 0, 0, 0];
let effect = null;
let tex = null;
let reInitEffect = true;
let isFloatTex = false;
let copyShader = null;
let copyShaderTexUni = null;
let copyShaderUVTexUni = null;
let copyShaderRGBAUni = null;

inWrap.onChange =
    inFilter.onChange =
    aniso.onChange =
    inPixelFormat.onChange = reInitLater;

inTex.onLinkChanged =
    inClear.onChange =
    inSize.onChange =
    inUVTex.onChange = updateUi;

render.onTriggered =
    op.preRender = doRender;

updateUi();

function initEffect()
{
    if (effect) effect.delete();
    if (tex) tex.delete();
    tex = null;
    effect = new CGL.TextureEffect(cgl, { "isFloatingPointTexture": CGL.Texture.isPixelFormatFloat(inPixelFormat.get()), "name": op.name });

    const cgl_aniso = Math.min(cgl.maxAnisotropic, parseFloat(aniso.get()));

    tex = new CGL.Texture(cgl,
    {
        "anisotropic": cgl_aniso,
        "name": "image_compose_v2_" + op.id,
        "pixelFormat": inPixelFormat.get(),
        "filter": getFilter(),
        "wrap": getWrap(),
        "width": getWidth(),
        "height": getHeight()
    });

    effect.setSourceTexture(tex);

    outWidth.set(getWidth());
    outHeight.set(getHeight());
    outRatio.set(getWidth() / getHeight());

    texOut.setRef(CGL.Texture.getEmptyTexture(cgl));

    reInitEffect = false;
    updateUi();
}

function getFilter()
{
    if (inFilter.get() == "nearest") return CGL.Texture.FILTER_NEAREST;
    else if (inFilter.get() == "linear") return CGL.Texture.FILTER_LINEAR;
    else if (inFilter.get() == "mipmap") return CGL.Texture.FILTER_MIPMAP;
}

function getWrap()
{
    if (inWrap.get() == "repeat") return CGL.Texture.WRAP_REPEAT;
    else if (inWrap.get() == "mirrored repeat") return CGL.Texture.WRAP_MIRRORED_REPEAT;
    else if (inWrap.get() == "clamp to edge") return CGL.Texture.WRAP_CLAMP_TO_EDGE;
}

function getWidth()
{
    let x = 0;
    if (inTex.get() && inSize.get() == "Auto") x = inTex.get().width;
    else if (inSize.get() == "Auto" || inSize.get() == "Canvas") x = cgl.canvasWidth;
    else if (inSize.get() == "ViewPort") x = cgl.getViewPort()[2];
    else x = Math.ceil(width.get());
    return op.patch.cgl.checkTextureSize(x);
}

function getHeight()
{
    let x = 0;

    if (inTex.get() && inSize.get() == "Auto") x = inTex.get().height;
    else if (inSize.get() == "Auto" || inSize.get() == "Canvas") x = cgl.canvasHeight;
    else if (inSize.get() == "ViewPort") x = cgl.getViewPort()[3];
    else x = Math.ceil(height.get());
    return op.patch.cgl.checkTextureSize(x);
}

function reInitLater()
{
    reInitEffect = true;
}

function updateResolution()
{
    if ((
            getWidth() != tex.width ||
            getHeight() != tex.height ||
            // tex.anisotropic != parseFloat(aniso.get()) ||
            // tex.isFloatingPoint() != CGL.Texture.isPixelFormatFloat(inPixelFormat.get()) ||
            tex.pixelFormat != inPixelFormat.get() ||
            tex.filter != getFilter() ||
            tex.wrap != getWrap()
        ) && (getWidth() !== 0 && getHeight() !== 0))
    {
        initEffect();
        effect.setSourceTexture(tex);
        // texOut.set(CGL.Texture.getEmptyTexture(cgl));
        texOut.setRef(tex);
        updateResolutionInfo();
        checkTypes();
    }
}

function updateResolutionInfo()
{
    let info = null;

    if (inSize.get() == "Manual")
    {
        info = null;
    }
    else if (inSize.get() == "Auto")
    {
        if (inTex.get()) info = "Input Texture";
        else info = "Canvas Size";

        info += ": " + getWidth() + " x " + getHeight();
    }

    let changed = false;
    changed = inSize.uiAttribs.info != info;
    inSize.setUiAttribs({ "info": info });
    if (changed) op.refreshParams();
}

function updateDefines()
{
    if (copyShader) copyShader.toggleDefine("USE_TEX", inTex.isLinked() || !inClear.get());
    if (copyShader) copyShader.toggleDefine("USE_UVTEX", inUVTex.isLinked());
}

function updateUi()
{
    aniso.setUiAttribs({ "greyout": getFilter() != CGL.Texture.FILTER_MIPMAP });

    r.setUiAttribs({ "greyout": inTex.isLinked() });
    b.setUiAttribs({ "greyout": inTex.isLinked() });
    g.setUiAttribs({ "greyout": inTex.isLinked() });
    a.setUiAttribs({ "greyout": inTex.isLinked() });

    inClear.setUiAttribs({ "greyout": inTex.isLinked() });
    width.setUiAttribs({ "greyout": inSize.get() != "Manual" });
    height.setUiAttribs({ "greyout": inSize.get() != "Manual" });

    if (tex)
        if (CGL.Texture.isPixelFormatFloat(inPixelFormat.get()) && getFilter() == CGL.Texture.FILTER_MIPMAP) op.setUiError("fpmipmap", "Don't use mipmap and 32bit at the same time, many systems do not support this.", 1);
        else op.setUiError("fpmipmap", null);

    updateResolutionInfo();
    updateDefines();
    checkTypes();
}

function checkTypes()
{
    if (tex)
        if (inTex.isLinked() && inTex.get() && (tex.isFloatingPoint() < inTex.get().isFloatingPoint()))
            op.setUiError("textypediff", "Warning: Mixing floating point and non floating point texture can result in data/precision loss", 1);
        else
            op.setUiError("textypediff", null);
}

op.preRender = () =>
{
    doRender();
};

function copyTexture()
{
    if (!copyShader)
    {
        copyShader = new CGL.Shader(cgl, "copytextureshader");
        copyShader.setSource(copyShader.getDefaultVertexShader(), attachments.imgcomp_frag);
        copyShaderTexUni = new CGL.Uniform(copyShader, "t", "tex", 0);
        copyShaderUVTexUni = new CGL.Uniform(copyShader, "t", "UVTex", 1);
        copyShaderRGBAUni = new CGL.Uniform(copyShader, "4f", "bgColor", r, g, b, a);
        updateDefines();
    }

    const keepPrevious = !inTex.get() && !inClear.get() && texOut.get();
    if (keepPrevious && texOut.get().tex == effect.getCurrentTargetTexture().tex) effect.switched = true;

    cgl.pushShader(copyShader);
    cgl.currentTextureEffect.bind();

    if (inTex.get()) cgl.setTexture(0, inTex.get().tex);
    else if (keepPrevious) cgl.setTexture(0, texOut.get().tex);
    if (inUVTex.get()) cgl.setTexture(1, inUVTex.get().tex);

    cgl.currentTextureEffect.finish();
    cgl.popShader();
}

function doRender()
{
    if (!effect || reInitEffect) initEffect();

    cgl.pushBlend(false);

    updateResolution();

    const oldEffect = cgl.currentTextureEffect;
    cgl.currentTextureEffect = effect;
    cgl.currentTextureEffect.imgCompVer = 3;
    cgl.currentTextureEffect.width = width.get();
    cgl.currentTextureEffect.height = height.get();
    effect.setSourceTexture(tex);

    effect.startEffect(inTex.get() || CGL.Texture.getEmptyTexture(cgl, isFloatTex), true);
    copyTexture();

    trigger.trigger();

    cgl.pushViewPort(0, 0, width.get(), height.get());

    effect.endEffect();
    texOut.setRef(effect.getCurrentSourceTexture());

    cgl.popViewPort();

    cgl.popBlend();
    cgl.currentTextureEffect = oldEffect;
}

}
};






// **************************************************************
// 
// Ops.Gl.ImageCompose.DrawImage_v3
// 
// **************************************************************

Ops.Gl.ImageCompose.DrawImage_v3= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"drawimage_frag":"#ifdef HAS_TEXTURES\n    IN vec2 texCoord;\n    UNI sampler2D tex;\n    UNI sampler2D image;\n#endif\n\n#ifdef TEX_TRANSFORM\n    IN mat3 transform;\n#endif\n// UNI float rotate;\n\n{{CGL.BLENDMODES}}\n\n#ifdef HAS_TEXTUREALPHA\n   UNI sampler2D imageAlpha;\n#endif\n\nUNI float amount;\n\n#ifdef ASPECT_RATIO\n    UNI float aspectTex;\n    UNI float aspectPos;\n#endif\n\nvoid main()\n{\n    vec4 blendRGBA=vec4(0.0,0.0,0.0,1.0);\n\n    #ifdef HAS_TEXTURES\n        vec2 tc=texCoord;\n\n        #ifdef TEX_FLIP_X\n            tc.x=1.0-tc.x;\n        #endif\n        #ifdef TEX_FLIP_Y\n            tc.y=1.0-tc.y;\n        #endif\n\n        #ifdef ASPECT_RATIO\n            #ifdef ASPECT_AXIS_X\n                tc.y=(1.0-aspectPos)-(((1.0-aspectPos)-tc.y)*aspectTex);\n            #endif\n            #ifdef ASPECT_AXIS_Y\n                tc.x=(1.0-aspectPos)-(((1.0-aspectPos)-tc.x)/aspectTex);\n            #endif\n        #endif\n\n        #ifdef TEX_TRANSFORM\n            vec3 coordinates=vec3(tc.x, tc.y,1.0);\n            tc=(transform * coordinates ).xy;\n        #endif\n\n        blendRGBA=texture(image,tc);\n\n        vec3 blend=blendRGBA.rgb;\n        vec4 baseRGBA=texture(tex,texCoord);\n        vec3 base=baseRGBA.rgb;\n\n\n        #ifdef PREMUL\n            blend.rgb = (blend.rgb) + (base.rgb * (1.0 - blendRGBA.a));\n        #endif\n\n        vec3 colNew=_blend(base,blend);\n\n\n\n\n        #ifdef REMOVE_ALPHA_SRC\n            blendRGBA.a=1.0;\n        #endif\n\n        #ifdef HAS_TEXTUREALPHA\n            vec4 colImgAlpha=texture(imageAlpha,tc);\n            float colImgAlphaAlpha=colImgAlpha.a;\n\n            #ifdef ALPHA_FROM_LUMINANCE\n                vec3 gray = vec3(dot(vec3(0.2126,0.7152,0.0722), colImgAlpha.rgb ));\n                colImgAlphaAlpha=(gray.r+gray.g+gray.b)/3.0;\n            #endif\n\n            #ifdef ALPHA_FROM_INV_UMINANCE\n                vec3 gray = vec3(dot(vec3(0.2126,0.7152,0.0722), colImgAlpha.rgb ));\n                colImgAlphaAlpha=1.0-(gray.r+gray.g+gray.b)/3.0;\n            #endif\n\n            #ifdef INVERT_ALPHA\n                colImgAlphaAlpha=clamp(colImgAlphaAlpha,0.0,1.0);\n                colImgAlphaAlpha=1.0-colImgAlphaAlpha;\n            #endif\n\n            blendRGBA.a=colImgAlphaAlpha*blendRGBA.a;\n        #endif\n    #endif\n\n    float am=amount;\n\n    #ifdef CLIP_REPEAT\n        if(tc.y>1.0 || tc.y<0.0 || tc.x>1.0 || tc.x<0.0)\n        {\n            // colNew.rgb=vec3(0.0);\n            am=0.0;\n        }\n    #endif\n\n    #ifdef ASPECT_RATIO\n        #ifdef ASPECT_CROP\n            if(tc.y>1.0 || tc.y<0.0 || tc.x>1.0 || tc.x<0.0)\n            {\n                colNew.rgb=base.rgb;\n                am=0.0;\n            }\n\n        #endif\n    #endif\n\n\n\n    #ifndef PREMUL\n        blendRGBA.rgb=mix(colNew,base,1.0-(am*blendRGBA.a));\n        blendRGBA.a=clamp(baseRGBA.a+(blendRGBA.a*am),0.,1.);\n    #endif\n\n    #ifdef PREMUL\n        // premultiply\n        // blendRGBA.rgb = (blendRGBA.rgb) + (baseRGBA.rgb * (1.0 - blendRGBA.a));\n        blendRGBA=vec4(\n            mix(colNew.rgb,base,1.0-(am*blendRGBA.a)),\n            blendRGBA.a*am+baseRGBA.a\n            );\n    #endif\n\n    #ifdef ALPHA_MASK\n    blendRGBA.a=baseRGBA.a;\n    #endif\n\n    outColor=blendRGBA;\n}\n\n\n\n\n\n\n\n","drawimage_vert":"IN vec3 vPosition;\nIN vec2 attrTexCoord;\nIN vec3 attrVertNormal;\n\nUNI mat4 projMatrix;\nUNI mat4 mvMatrix;\n\nOUT vec2 texCoord;\n// OUT vec3 norm;\n\n#ifdef TEX_TRANSFORM\n    UNI float posX;\n    UNI float posY;\n    UNI float scaleX;\n    UNI float scaleY;\n    UNI float rotate;\n    OUT mat3 transform;\n#endif\n\nvoid main()\n{\n   texCoord=attrTexCoord;\n//   norm=attrVertNormal;\n\n   #ifdef TEX_TRANSFORM\n        vec3 coordinates=vec3(attrTexCoord.x, attrTexCoord.y,1.0);\n        float angle = radians( rotate );\n        vec2 scale= vec2(scaleX,scaleY);\n        vec2 translate= vec2(posX,posY);\n\n        transform = mat3(   scale.x * cos( angle ), scale.x * sin( angle ), 0.0,\n            - scale.y * sin( angle ), scale.y * cos( angle ), 0.0,\n            - 0.5 * scale.x * cos( angle ) + 0.5 * scale.y * sin( angle ) - 0.5 * translate.x*2.0 + 0.5,  - 0.5 * scale.x * sin( angle ) - 0.5 * scale.y * cos( angle ) - 0.5 * translate.y*2.0 + 0.5, 1.0);\n   #endif\n\n   gl_Position = projMatrix * mvMatrix * vec4(vPosition,  1.0);\n}\n",};
const
    render = op.inTrigger("render"),
    blendMode = CGL.TextureEffect.AddBlendSelect(op, "blendMode"),
    amount = op.inFloatSlider("amount", 1),

    image = op.inTexture("Image"),
    inAlphaPremul = op.inBool("Premultiplied", false),
    inAlphaMask = op.inBool("Alpha Mask", false),
    removeAlphaSrc = op.inBool("removeAlphaSrc", false),

    imageAlpha = op.inTexture("Mask"),
    alphaSrc = op.inDropDown("Mask Src", ["alpha channel", "luminance", "luminance inv"], "luminance"),
    invAlphaChannel = op.inBool("Invert alpha channel"),

    inAspect = op.inBool("Aspect Ratio", false),
    inAspectAxis = op.inDropDown("Stretch Axis", ["X", "Y"], "X"),
    inAspectPos = op.inFloatSlider("Position", 0.0),
    inAspectCrop = op.inBool("Crop", false),

    trigger = op.outTrigger("trigger");

blendMode.set("normal");
const cgl = op.patch.cgl;
const shader = new CGL.Shader(cgl, "drawimage");

imageAlpha.onLinkChanged = updateAlphaPorts;

op.setPortGroup("Aspect Ratio", [inAspect, inAspectPos, inAspectCrop, inAspectAxis]);
op.setPortGroup("Mask", [imageAlpha, alphaSrc, invAlphaChannel]);

function updateAlphaPorts()
{
    if (imageAlpha.isLinked())
    {
        removeAlphaSrc.setUiAttribs({ "greyout": true });
        alphaSrc.setUiAttribs({ "greyout": false });
        invAlphaChannel.setUiAttribs({ "greyout": false });
    }
    else
    {
        removeAlphaSrc.setUiAttribs({ "greyout": false });
        alphaSrc.setUiAttribs({ "greyout": true });
        invAlphaChannel.setUiAttribs({ "greyout": true });
    }
}

op.toWorkPortsNeedToBeLinked(image);

shader.setSource(attachments.drawimage_vert, attachments.drawimage_frag);

const
    textureUniform = new CGL.Uniform(shader, "t", "tex", 0),
    textureImaghe = new CGL.Uniform(shader, "t", "image", 1),
    textureAlpha = new CGL.Uniform(shader, "t", "imageAlpha", 2),
    uniTexAspect = new CGL.Uniform(shader, "f", "aspectTex", 1),
    uniAspectPos = new CGL.Uniform(shader, "f", "aspectPos", inAspectPos);

inAspect.onChange =
    inAspectCrop.onChange =
    inAspectAxis.onChange = updateAspectRatio;

function updateAspectRatio()
{
    shader.removeDefine("ASPECT_AXIS_X");
    shader.removeDefine("ASPECT_AXIS_Y");
    shader.removeDefine("ASPECT_CROP");

    inAspectPos.setUiAttribs({ "greyout": !inAspect.get() });
    inAspectCrop.setUiAttribs({ "greyout": !inAspect.get() });
    inAspectAxis.setUiAttribs({ "greyout": !inAspect.get() });

    if (inAspect.get())
    {
        shader.define("ASPECT_RATIO");

        if (inAspectCrop.get()) shader.define("ASPECT_CROP");

        if (inAspectAxis.get() == "X") shader.define("ASPECT_AXIS_X");
        if (inAspectAxis.get() == "Y") shader.define("ASPECT_AXIS_Y");
    }
    else
    {
        shader.removeDefine("ASPECT_RATIO");
        if (inAspectCrop.get()) shader.define("ASPECT_CROP");

        if (inAspectAxis.get() == "X") shader.define("ASPECT_AXIS_X");
        if (inAspectAxis.get() == "Y") shader.define("ASPECT_AXIS_Y");
    }
}

//
// texture flip
//
const flipX = op.inBool("flip x");
const flipY = op.inBool("flip y");

//
// texture transform
//

let doTransform = op.inBool("Transform");

let scaleX = op.inFloatSlider("Scale X", 1);
let scaleY = op.inFloatSlider("Scale Y", 1);

let posX = op.inFloat("Position X", 0);
let posY = op.inFloat("Position Y", 0);

let rotate = op.inFloat("Rotation", 0);

const inClipRepeat = op.inBool("Clip Repeat", false);

const uniScaleX = new CGL.Uniform(shader, "f", "scaleX", scaleX);
const uniScaleY = new CGL.Uniform(shader, "f", "scaleY", scaleY);
const uniPosX = new CGL.Uniform(shader, "f", "posX", posX);
const uniPosY = new CGL.Uniform(shader, "f", "posY", posY);
const uniRotate = new CGL.Uniform(shader, "f", "rotate", rotate);

doTransform.onChange = updateTransformPorts;

function updateTransformPorts()
{
    shader.toggleDefine("TEX_TRANSFORM", doTransform.get());

    scaleX.setUiAttribs({ "greyout": !doTransform.get() });
    scaleY.setUiAttribs({ "greyout": !doTransform.get() });
    posX.setUiAttribs({ "greyout": !doTransform.get() });
    posY.setUiAttribs({ "greyout": !doTransform.get() });
    rotate.setUiAttribs({ "greyout": !doTransform.get() });
}

CGL.TextureEffect.setupBlending(op, shader, blendMode, amount);

const amountUniform = new CGL.Uniform(shader, "f", "amount", amount);

render.onTriggered = doRender;

inClipRepeat.onChange =
    imageAlpha.onChange =
    inAlphaPremul.onChange =
    inAlphaMask.onChange =
    invAlphaChannel.onChange =
    flipY.onChange =
    flipX.onChange =
    removeAlphaSrc.onChange =
    alphaSrc.onChange = updateDefines;

updateTransformPorts();
updateAlphaPorts();
updateAspectRatio();
updateDefines();

function updateDefines()
{
    shader.toggleDefine("REMOVE_ALPHA_SRC", removeAlphaSrc.get());
    shader.toggleDefine("ALPHA_MASK", inAlphaMask.get());

    shader.toggleDefine("CLIP_REPEAT", inClipRepeat.get());

    shader.toggleDefine("HAS_TEXTUREALPHA", imageAlpha.get() && imageAlpha.get().tex);

    shader.toggleDefine("TEX_FLIP_X", flipX.get());
    shader.toggleDefine("TEX_FLIP_Y", flipY.get());

    shader.toggleDefine("INVERT_ALPHA", invAlphaChannel.get());

    shader.toggleDefine("ALPHA_FROM_LUMINANCE", alphaSrc.get() == "luminance");
    shader.toggleDefine("ALPHA_FROM_INV_UMINANCE", alphaSrc.get() == "luminance_inv");
    shader.toggleDefine("PREMUL", inAlphaPremul.get());
}

function doRender()
{
    if (!CGL.TextureEffect.checkOpInEffect(op)) return;

    const tex = image.get();
    if (tex && tex.tex && amount.get() > 0.0)
    {
        cgl.pushShader(shader);
        cgl.currentTextureEffect.bind();

        const imgTex = cgl.currentTextureEffect.getCurrentSourceTexture();
        cgl.setTexture(0, imgTex.tex);

        // if (imgTex && tex)
        // {
        //     if (tex.textureType != imgTex.textureType && (tex.textureType == CGL.Texture.TYPE_FLOAT))
        //         op.setUiError("textypediff", "Drawing 32bit texture into an 8 bit can result in data/precision loss", 1);
        //     else
        //         op.setUiError("textypediff", null);
        // }

        const asp = 1 / (cgl.currentTextureEffect.getWidth() / cgl.currentTextureEffect.getHeight()) * (tex.width / tex.height);
        // uniTexAspect.setValue(1 / (tex.height / tex.width * imgTex.width / imgTex.height));

        uniTexAspect.setValue(asp);

        cgl.setTexture(1, tex.tex);
        // cgl.gl.bindTexture(cgl.gl.TEXTURE_2D, image.get().tex );

        if (imageAlpha.get() && imageAlpha.get().tex)
        {
            cgl.setTexture(2, imageAlpha.get().tex);
            // cgl.gl.bindTexture(cgl.gl.TEXTURE_2D, imageAlpha.get().tex );
        }

        // cgl.pushBlend(false);

        cgl.pushBlendMode(CGL.BLEND_NONE, true);

        cgl.currentTextureEffect.finish();
        cgl.popBlendMode();

        // cgl.popBlend();

        cgl.popShader();
    }

    trigger.trigger();
}

}
};






// **************************************************************
// 
// Ops.Gl.ImageCompose.Desaturate
// 
// **************************************************************

Ops.Gl.ImageCompose.Desaturate= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"desaturate_frag":"\nIN vec2 texCoord;\nUNI sampler2D tex;\nUNI float amount;\n\n#ifdef MASK\n    UNI sampler2D mask;\n#endif\n\nvec3 desaturate(vec3 color, float amount)\n{\n   vec3 gray = vec3(dot(vec3(0.2126,0.7152,0.0722), color));\n   return vec3(mix(color, gray, amount));\n}\n\nvoid main()\n{\n    vec4 col=texture(tex,texCoord);\n\n    float am=amount;\n    #ifdef MASK\n        am*=1.0-texture(mask,texCoord).r;\n        #ifdef INVERTMASK\n        am=1.0-am;\n        #endif\n    #endif\n\n    col.rgb=desaturate(col.rgb,am);\n    outColor= col;\n}",};
const render = op.inTrigger("render");
const trigger = op.outTrigger("trigger");
const amount = op.inFloatSlider("amount", 1);
const inMask = op.inTexture("Mask");
const invertMask = op.inBool("Invert Mask");

const cgl = op.patch.cgl;
const shader = new CGL.Shader(cgl, op.name, op);

shader.setSource(shader.getDefaultVertexShader(), attachments.desaturate_frag);
let textureUniform = new CGL.Uniform(shader, "t", "tex", 0);
let masktextureUniform = new CGL.Uniform(shader, "t", "mask", 1);
let amountUniform = new CGL.Uniform(shader, "f", "amount", amount);

invertMask.onChange = function ()
{
    if (invertMask.get())shader.define("INVERTMASK");
    else shader.removeDefine("INVERTMASK");
};

inMask.onChange = function ()
{
    if (inMask.get())shader.define("MASK");
    else shader.removeDefine("MASK");
};

render.onTriggered = function ()
{
    if (!CGL.TextureEffect.checkOpInEffect(op)) return;

    cgl.pushShader(shader);
    cgl.currentTextureEffect.bind();

    cgl.setTexture(0, cgl.currentTextureEffect.getCurrentSourceTexture().tex);

    if (inMask.get()) cgl.setTexture(1, inMask.get().tex);

    cgl.currentTextureEffect.finish();
    cgl.popShader();

    trigger.trigger();
};

}
};






// **************************************************************
// 
// Ops.Gl.ImageCompose.Blur
// 
// **************************************************************

Ops.Gl.ImageCompose.Blur= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"blur_frag":"IN vec2 texCoord;\nUNI sampler2D tex;\nUNI float dirX;\nUNI float dirY;\nUNI float amount;\n\n#ifdef HAS_MASK\n    UNI sampler2D imageMask;\n#endif\n\nfloat random(vec3 scale, float seed)\n{\n    return fract(sin(dot(gl_FragCoord.xyz + seed, scale)) * 43758.5453 + seed);\n}\n\nvoid main()\n{\n    vec4 color = vec4(0.0);\n    float total = 0.0;\n\n    float am=amount;\n    #ifdef HAS_MASK\n        am=amount*texture(imageMask,texCoord).r;\n        if(am<=0.02)\n        {\n            outColor=texture(tex, texCoord);\n            return;\n        }\n    #endif\n\n    vec2 delta=vec2(dirX*am*0.01,dirY*am*0.01);\n\n\n    float offset = random(vec3(12.9898, 78.233, 151.7182), 0.0);\n\n    #ifdef MOBILE\n        offset = 0.1;\n    #endif\n\n    #if defined(FASTBLUR) && !defined(MOBILE)\n        const float range=5.0;\n    #else\n        const float range=20.0;\n    #endif\n\n    for (float t = -range; t <= range; t+=1.0)\n    {\n        float percent = (t + offset - 0.5) / range;\n        float weight = 1.0 - abs(percent);\n        vec4 smpl = texture(tex, texCoord + delta * percent);\n\n        smpl.rgb *= smpl.a;\n\n        color += smpl * weight;\n        total += weight;\n    }\n\n    outColor= color / total;\n\n    outColor.rgb /= outColor.a + 0.00001;\n\n\n\n}\n",};
const render = op.inTrigger("render");
const trigger = op.outTrigger("trigger");
const amount = op.inFloat("amount");
const direction = op.inSwitch("direction", ["both", "vertical", "horizontal"], "both");
const fast = op.inBool("Fast", true);
const cgl = op.patch.cgl;

amount.set(10);

let shader = new CGL.Shader(cgl, "blur");

shader.define("FASTBLUR");

fast.onChange = function ()
{
    if (fast.get()) shader.define("FASTBLUR");
    else shader.removeDefine("FASTBLUR");
};

shader.setSource(shader.getDefaultVertexShader(), attachments.blur_frag);
let textureUniform = new CGL.Uniform(shader, "t", "tex", 0);

let uniDirX = new CGL.Uniform(shader, "f", "dirX", 0);
let uniDirY = new CGL.Uniform(shader, "f", "dirY", 0);

let uniWidth = new CGL.Uniform(shader, "f", "width", 0);
let uniHeight = new CGL.Uniform(shader, "f", "height", 0);

let uniAmount = new CGL.Uniform(shader, "f", "amount", amount.get());
amount.onChange = function () { uniAmount.setValue(amount.get()); };

let textureAlpha = new CGL.Uniform(shader, "t", "imageMask", 1);

let showingError = false;

function fullScreenBlurWarning()
{
    if (cgl.currentTextureEffect.getCurrentSourceTexture().width == cgl.canvasWidth &&
        cgl.currentTextureEffect.getCurrentSourceTexture().height == cgl.canvasHeight)
    {
        op.setUiError("warning", "Full screen blurs are slow! Try reducing the resolution to 1/2 or a 1/4", 0);
    }
    else
    {
        op.setUiError("warning", null);
    }
}

let dir = 0;
direction.onChange = function ()
{
    if (direction.get() == "both")dir = 0;
    if (direction.get() == "horizontal")dir = 1;
    if (direction.get() == "vertical")dir = 2;
};

let mask = op.inTexture("mask");

mask.onChange = function ()
{
    if (mask.get() && mask.get().tex) shader.define("HAS_MASK");
    else shader.removeDefine("HAS_MASK");
};

render.onTriggered = function ()
{
    if (!CGL.TextureEffect.checkOpInEffect(op)) return;

    cgl.pushShader(shader);

    uniWidth.setValue(cgl.currentTextureEffect.getCurrentSourceTexture().width);
    uniHeight.setValue(cgl.currentTextureEffect.getCurrentSourceTexture().height);

    fullScreenBlurWarning();

    // first pass
    if (dir === 0 || dir == 2)
    {
        cgl.currentTextureEffect.bind();
        cgl.setTexture(0, cgl.currentTextureEffect.getCurrentSourceTexture().tex);

        if (mask.get() && mask.get().tex)
        {
            cgl.setTexture(1, mask.get().tex);
            // cgl.gl.bindTexture(cgl.gl.TEXTURE_2D, mask.get().tex );
        }

        uniDirX.setValue(0.0);
        uniDirY.setValue(1.0);

        cgl.currentTextureEffect.finish();
    }

    // second pass
    if (dir === 0 || dir == 1)
    {
        cgl.currentTextureEffect.bind();
        cgl.setTexture(0, cgl.currentTextureEffect.getCurrentSourceTexture().tex);

        if (mask.get() && mask.get().tex)
        {
            cgl.setTexture(1, mask.get().tex);
            // cgl.gl.bindTexture(cgl.gl.TEXTURE_2D, mask.get().tex );
        }

        uniDirX.setValue(1.0);
        uniDirY.setValue(0.0);

        cgl.currentTextureEffect.finish();
    }

    cgl.popShader();
    trigger.trigger();
};

}
};






// **************************************************************
// 
// Ops.Gl.Textures.CopyTexture_v3
// 
// **************************************************************

Ops.Gl.Textures.CopyTexture_v3= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"copytexture_frag":"UNI float a;\nUNI sampler2D tex;\n\n#ifdef TEX_MASK\nUNI sampler2D texMask;\n#endif\n\nIN vec2 texCoord;\n\nvoid main()\n{\n    vec2 tc=texCoord;\n\n    #ifdef FLIPX\n        tc.x=1.0-tc.x;\n    #endif\n    #ifdef FLIPY\n        tc.y=1.0-tc.y;\n    #endif\n\n    vec4 col=texture(tex,tc);\n\n    #ifdef TEX_MASK\n        col.a=texture(texMask,tc).r;\n    #endif\n\n    #ifdef GREY_R\n        col.rgb=vec3(col.r);\n    #endif\n\n    #ifdef GREY_G\n        col.rgb=vec3(col.g);\n    #endif\n\n    #ifdef GREY_B\n        col.rgb=vec3(col.b);\n    #endif\n\n    #ifdef GREY_A\n        col.rgb=vec3(col.a);\n    #endif\n\n    #ifdef GREY_LUMI\n        col.rgb=vec3( dot(vec3(0.2126,0.7152,0.0722), col.rgb) );\n    #endif\n\n\n    #ifdef INVERT_A\n        col.a=1.0-col.a;\n    #endif\n\n    #ifdef INVERT_R\n        col.r=1.0-col.r;\n    #endif\n\n    #ifdef INVERT_G\n        col.g=1.0-col.g;\n    #endif\n\n    #ifdef INVERT_B\n        col.b=1.0-col.b;\n    #endif\n\n    #ifdef ALPHA_1\n        col.a=1.0;\n    #endif\n\n\n\n\n    outColor= col;\n}",};
const
    render = op.inTriggerButton("render"),
    inTexture = op.inTexture("Texture"),
    inTextureMask = op.inTexture("Alpha Mask"),
    useVPSize = op.inBool("use original size", true),
    width = op.inInt("width", 640),
    height = op.inInt("height", 360),
    tfilter = op.inSwitch("filter", ["nearest", "linear", "mipmap"], "linear"),
    inPixelFormat = op.inDropDown("Pixel Format", CGL.Texture.PIXELFORMATS, CGL.Texture.PFORMATSTR_RGBA8UB),
    aniso = op.inSwitch("Anisotropic", ["0", "1", "2", "4", "8", "16"], "0"),

    twrap = op.inDropDown("wrap", ["clamp to edge", "repeat", "mirrored repeat"], "clamp to edge"),
    alphaMaskMethod = op.inSwitch("Alpha Mask Source", ["A", "1"], "A"),
    greyscale = op.inSwitch("Convert Greyscale", ["Off", "R", "G", "B", "A", "Luminance"], "Off"),
    invertR = op.inBool("Invert R", false),
    invertG = op.inBool("Invert G", false),
    invertB = op.inBool("Invert B", false),
    invertA = op.inBool("Invert A", false),

    flipX = op.inBool("Flip X", false),
    flipY = op.inBool("Flip Y", false),

    trigger = op.outTrigger("trigger"),
    texOut = op.outTexture("texture_out", null),
    outRatio = op.outNumber("Aspect Ratio");

alphaMaskMethod.setUiAttribs({ "hidePort": true });
greyscale.setUiAttribs({ "hidePort": true });
invertR.setUiAttribs({ "hidePort": true });
invertG.setUiAttribs({ "hidePort": true });
invertB.setUiAttribs({ "hidePort": true });

let autoRefreshTimeout = null;
const cgl = op.patch.cgl;
let lastTex = null;
let effect = null;
let tex = null;
let needsResUpdate = true;
let oldTex = null;

let w = 2,
    h = 2;
const prevViewPort = [0, 0, 0, 0];
let reInitEffect = true;

op.toWorkPortsNeedToBeLinked(render, inTexture);
op.setPortGroup("Size", [useVPSize, width, height]);

const bgShader = new CGL.Shader(cgl, "copytexture");
bgShader.setSource(bgShader.getDefaultVertexShader(), attachments.copytexture_frag);
const textureUniform = new CGL.Uniform(bgShader, "t", "tex", 0);
let textureMaskUniform = new CGL.Uniform(bgShader, "t", "texMask", 1);

let selectedFilter = CGL.Texture.FILTER_LINEAR;
let selectedWrap = CGL.Texture.WRAP_CLAMP_TO_EDGE;

flipX.onChange =
    flipY.onChange =
    alphaMaskMethod.onChange =
    aniso.onChange =
    greyscale.onChange =
    invertR.onChange =
    invertG.onChange =
    invertB.onChange =
    twrap.onChange =
    tfilter.onChange =
    inPixelFormat.onChange =
    render.onLinkChanged =
    inTextureMask.onChange =
    inTexture.onLinkChanged = () => { updateSoon(); };

inTexture.onChange = () =>
{
    if (oldTex != inTexture.get()) { updateSoon(); }
    oldTex = inTexture.get();
};

render.onTriggered = doRender;
updateUi();

function initEffect()
{
    if (effect) effect.delete();
    if (tex)
    {
        tex.delete();
        tex = null;
    }
    effect = new CGL.TextureEffect(cgl, { "pixelFormat": inPixelFormat.get(), "clear": false });

    if (!tex ||
        tex.width != Math.floor(width.get()) ||
        tex.height != Math.floor(height.get()) ||
        tex.wrap != selectedWrap ||
        tex.pixelFormat != inPixelFormat.get()
    )
    {
        const cgl_aniso = Math.min(cgl.maxAnisotropic, parseFloat(aniso.get()));

        if (tex) tex.delete();
        tex = new CGL.Texture(cgl,
            {
                "name": "copytexture_" + op.id,
                "pixelFormat": inPixelFormat.get(),
                "anisotropic": cgl_aniso,
                "filter": selectedFilter,
                "wrap": selectedWrap,
                "width": Math.floor(width.get()),
                "height": Math.floor(height.get())
            });
    }

    effect.setSourceTexture(tex);
    updateUi();
    reInitEffect = false;
}

function updateSoon()
{
    updateParams();
    reInitEffect = true;

    if (!render.isLinked() || !inTexture.isLinked()) texOut.setRef(CGL.Texture.getEmptyTexture(cgl));
}

function updateResolution()
{
    if (!inTexture.get() || inTexture.get() == CGL.Texture.getEmptyTexture(cgl)) return;
    if (!effect) initEffect();

    if (useVPSize.get())
    {
        w = inTexture.get().width;
        h = inTexture.get().height;
    }
    else
    {
        w = Math.floor(width.get());
        h = Math.floor(height.get());
    }

    if ((w != tex.width || h != tex.height) && (w !== 0 && h !== 0))
    {
        height.set(h);
        width.set(w);
        tex.filter = selectedFilter;
        tex.setSize(w, h);
        outRatio.set(w / h);
        effect.setSourceTexture(tex);
    }

    // if (texOut.get() && selectedFilter != CGL.Texture.FILTER_NEAREST)
    // {
    //     if (!texOut.get().isPowerOfTwo()) op.setUiError("hintnpot", "texture dimensions not power of two! - texture filtering when scaling will not work on ios devices.", 0);
    //     else op.setUiError("hintnpot", null, 0);
    // }
    // else op.setUiError("hintnpot", null, 0);

    needsResUpdate = false;
}

function updateUi()
{
    if (!CABLES.UI) return;
    aniso.setUiAttribs({ "greyout": tfilter.get() != "mipmap" });
    width.setUiAttribs({ "greyout": useVPSize.get() });
    height.setUiAttribs({ "greyout": useVPSize.get() });
}

function updateResolutionLater()
{
    needsResUpdate = true;
    updateSoon();
}

useVPSize.onChange = function ()
{
    updateUi();
    if (useVPSize.get())
    {
        width.onChange = null;
        height.onChange = null;
    }
    else
    {
        width.onChange = updateResolutionLater;
        height.onChange = updateResolutionLater;
    }
    updateResolution();
};

function doRender()
{
    // op.patch.removeOnAnimCallback(doRender);
    // if (!inTexture.get())

    if (!inTexture.get() || inTexture.get() == CGL.Texture.getEmptyTexture(cgl)) texOut.setRef(CGL.Texture.getEmptyTexture(cgl));

    if (!inTexture.get() || inTexture.get() == CGL.Texture.getEmptyTexture(cgl))
    {
        lastTex = null; // CGL.Texture.getEmptyTexture(cgl);
        trigger.trigger();
        return;
    }
    else
    if (!effect || reInitEffect || lastTex != inTexture.get())
    {
        initEffect();
    }
    const vp = cgl.getViewPort();
    prevViewPort[0] = vp[0];
    prevViewPort[1] = vp[1];
    prevViewPort[2] = vp[2];
    prevViewPort[3] = vp[3];

    updateResolution();

    lastTex = inTexture.get();
    const oldEffect = cgl.currentTextureEffect;
    cgl.currentTextureEffect = effect;
    effect.setSourceTexture(tex);

    effect.startEffect();

    // render background color...
    cgl.pushShader(bgShader);
    cgl.currentTextureEffect.bind();
    cgl.setTexture(0, inTexture.get().tex);
    if (inTextureMask.get()) cgl.setTexture(1, inTextureMask.get().tex);

    cgl.pushBlend(false);

    cgl.currentTextureEffect.finish();
    cgl.popShader();

    cgl.popBlend();

    texOut.setRef(effect.getCurrentSourceTexture());

    effect.endEffect();

    cgl.setViewPort(prevViewPort[0], prevViewPort[1], prevViewPort[2], prevViewPort[3]);

    cgl.currentTextureEffect = oldEffect;

    cgl.setTexture(0, CGL.Texture.getEmptyTexture(cgl).tex);

    trigger.trigger();
}

function updateParams()
{
    bgShader.toggleDefine("FLIPX", flipX.get());
    bgShader.toggleDefine("FLIPY", flipY.get());

    bgShader.toggleDefine("TEX_MASK", inTextureMask.get());

    bgShader.toggleDefine("GREY_R", greyscale.get() === "R");
    bgShader.toggleDefine("GREY_G", greyscale.get() === "G");
    bgShader.toggleDefine("GREY_B", greyscale.get() === "B");
    bgShader.toggleDefine("GREY_A", greyscale.get() === "A");
    bgShader.toggleDefine("GREY_LUMI", greyscale.get() === "Luminance");

    bgShader.toggleDefine("ALPHA_1", alphaMaskMethod.get() === "1");
    bgShader.toggleDefine("ALPHA_A", alphaMaskMethod.get() === "A");

    bgShader.toggleDefine("INVERT_R", invertR.get());
    bgShader.toggleDefine("INVERT_G", invertG.get());
    bgShader.toggleDefine("INVERT_B", invertB.get());
    bgShader.toggleDefine("INVERT_A", invertA.get());

    if (twrap.get() == "repeat") selectedWrap = CGL.Texture.WRAP_REPEAT;
    else if (twrap.get() == "mirrored repeat") selectedWrap = CGL.Texture.WRAP_MIRRORED_REPEAT;
    else if (twrap.get() == "clamp to edge") selectedWrap = CGL.Texture.WRAP_CLAMP_TO_EDGE;

    if (tfilter.get() == "nearest") selectedFilter = CGL.Texture.FILTER_NEAREST;
    else if (tfilter.get() == "linear") selectedFilter = CGL.Texture.FILTER_LINEAR;
    else if (tfilter.get() == "mipmap") selectedFilter = CGL.Texture.FILTER_MIPMAP;

    if (bgShader.needsRecompile())
    {
        reInitEffect = true;
    }
    if (tex && (
        tex.width != Math.floor(width.get()) ||
            tex.height != Math.floor(height.get()) ||
            tex.wrap != selectedWrap ||
            tex.pixelFormat != inPixelFormat.get()
    ))
    {
        reInitEffect = true;
    }
}

}
};






// **************************************************************
// 
// Ops.Gl.ImageCompose.RgbMultiply
// 
// **************************************************************

Ops.Gl.ImageCompose.RgbMultiply= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"rgbmul_frag":"IN vec2 texCoord;\nUNI sampler2D tex;\nUNI float r;\nUNI float g;\nUNI float b;\n\nvoid main()\n{\n   vec4 col=vec4(1.0,0.0,0.0,1.0);\n   col=texture(tex,texCoord);\n   col.r*=r;\n   col.g*=g;\n   col.b*=b;\n   outColor= col;\n}\n",};
const render = op.inTrigger("render");
const r = op.inFloat("r", 1);
const g = op.inFloat("g", 1);
const b = op.inFloat("b", 1);
const trigger = op.outTrigger("trigger");

const cgl = op.patch.cgl;
const shader = new CGL.Shader(cgl, op.name, op);

shader.setSource(shader.getDefaultVertexShader(), attachments.rgbmul_frag);
const textureUniform = new CGL.Uniform(shader, "t", "tex", 0);
const uniformR = new CGL.Uniform(shader, "f", "r", r);
const uniformG = new CGL.Uniform(shader, "f", "g", g);
const uniformB = new CGL.Uniform(shader, "f", "b", b);

render.onTriggered = function ()
{
    if (!CGL.TextureEffect.checkOpInEffect(op)) return;

    cgl.pushShader(shader);
    cgl.currentTextureEffect.bind();

    cgl.setTexture(0, cgl.currentTextureEffect.getCurrentSourceTexture().tex);

    cgl.currentTextureEffect.finish();
    cgl.popShader();

    trigger.trigger();
};

}
};






// **************************************************************
// 
// Ops.Gl.ImageCompose.FastBlur_v2
// 
// **************************************************************

Ops.Gl.ImageCompose.FastBlur_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"blur_frag":"\nUNI sampler2D tex;\n#ifdef USE_MASK\n    UNI sampler2D texMask;\n#endif\nUNI float amount;\nUNI float pass;\n\nIN vec2 texCoord;\n\nUNI float dirX;\nUNI float dirY;\nUNI float width;\nUNI float height;\n\nIN vec2 coord0;\nIN vec2 coord1;\nIN vec2 coord2;\nIN vec2 coord3;\nIN vec2 coord4;\nIN vec2 coord5;\nIN vec2 coord6;\n\n#ifdef HAS_MASK\n    UNI sampler2D imageMask;\n#endif\n\nvoid main()\n{\n    vec4 color = vec4(0.0);\n\n    #ifdef USE_MASK\n        #ifdef MASK_INVERT\n            if(texture(texMask,texCoord).r<0.5)\n            {\n                outColor= texture(tex, texCoord);\n                return;\n            }\n        #endif\n\n        #ifndef MASK_INVERT\n            if(texture(texMask,texCoord).r>0.5)\n            {\n                outColor= texture(tex, texCoord);\n                return;\n            }\n        #endif\n    #endif\n\n    color += texture(tex, coord0) * 0.06927096443792478;\n    color += texture(tex, coord1) * 0.1383328848652136;\n    color += texture(tex, coord2) * 0.21920904690397863;\n    color += texture(tex, coord3) * 0.14637421;\n    color += texture(tex, coord4) * 0.21920904690397863;\n    color += texture(tex, coord5) * 0.1383328848652136;\n    color += texture(tex, coord6) * 0.06927096443795711;\n\n    outColor= color;\n}","blur_vert":"\nIN vec3 vPosition;\nIN vec2 attrTexCoord;\nIN vec3 attrVertNormal;\nOUT vec2 texCoord;\nOUT vec3 norm;\nUNI mat4 projMatrix;\nUNI mat4 mvMatrix;\nUNI mat4 modelMatrix;\n\nUNI float pass;\nUNI float dirX;\nUNI float dirY;\nUNI float width;\nUNI float height;\n\nOUT vec2 coord0;\nOUT vec2 coord1;\nOUT vec2 coord2;\nOUT vec2 coord3;\nOUT vec2 coord4;\nOUT vec2 coord5;\nOUT vec2 coord6;\n\nvoid main()\n{\n    texCoord=attrTexCoord;\n    norm=attrVertNormal;\n    vec4 pos=vec4(vPosition,  1.0);\n    {{MODULE_VERTEX_POSITION}}\n\n    vec2 dir=vec2(dirX,dirY);\n    vec2 res=vec2( (1.) / width , (1.) / height )*dir;\n\n    coord3= attrTexCoord;\n\n    coord0= attrTexCoord + (-3.0368997744118595 * res);\n    coord1= attrTexCoord + (-2.089778445362373 * res);\n    coord2= attrTexCoord + (-1.2004366090034069 * res);\n    coord4= attrTexCoord + (1.2004366090034069 * res);\n    coord5= attrTexCoord + (2.089778445362373* res);\n    coord6= attrTexCoord + (3.0368997744118595 * res);\n\n    #ifdef CLAMP\n        coord0=clamp(coord0,0.0,1.0);\n        coord1=clamp(coord1,0.0,1.0);\n        coord2=clamp(coord2,0.0,1.0);\n        coord3=clamp(coord3,0.0,1.0);\n        coord4=clamp(coord4,0.0,1.0);\n        coord5=clamp(coord5,0.0,1.0);\n        coord6=clamp(coord6,0.0,1.0);\n    #endif\n\n    gl_Position = projMatrix * mvMatrix * pos;\n}\n",};
// http://dev.theomader.com/gaussian-kernel-calculator/
// http://rastergrid.com/blog/2010/09/efficient-gaussian-blur-with-linear-sampling/

const
    render = op.inTrigger("render"),
    trigger = op.outTrigger("trigger"),
    inPasses = op.inInt("Passes", 3),
    clamp = op.inBool("Clamp", false),
    direction = op.inDropDown("direction", ["both", "vertical", "horizontal"], "both"),
    mask = op.inTexture("Mask"),
    maskInvert = op.inBool("Mask Invert", false);

const cgl = op.patch.cgl;
const shader = new CGL.Shader(cgl, "fastblur");

op.setPortGroup("Mask", [mask, maskInvert]);

shader.setSource(attachments.blur_vert, attachments.blur_frag);
const
    textureUniform = new CGL.Uniform(shader, "t", "tex", 0),
    uniDirX = new CGL.Uniform(shader, "f", "dirX", 0),
    uniDirY = new CGL.Uniform(shader, "f", "dirY", 0),
    uniWidth = new CGL.Uniform(shader, "f", "width", 0),
    uniHeight = new CGL.Uniform(shader, "f", "height", 0),
    uniPass = new CGL.Uniform(shader, "f", "pass", 0),
    uniAmount = new CGL.Uniform(shader, "f", "amount", inPasses.get()),
    textureAlpha = new CGL.Uniform(shader, "t", "texMask", 1);

inPasses.onChange = () => { uniAmount.setValue(inPasses.get()); };

let dir = 0;
direction.onChange = () =>
{
    if (direction.get() == "both") dir = 0;
    if (direction.get() == "horizontal") dir = 1;
    if (direction.get() == "vertical") dir = 2;
};

clamp.onChange = () => { shader.toggleDefine("CLAMP", clamp.get()); };

maskInvert.onChange =
    mask.onChange = updateDefines;
updateDefines();

function updateDefines()
{
    shader.toggleDefine("USE_MASK", mask.isLinked());
    shader.toggleDefine("MASK_INVERT", maskInvert.get());

    maskInvert.setUiAttribs({ "greyout": !mask.isLinked() });
}

render.onTriggered = function ()
{
    if (!CGL.TextureEffect.checkOpInEffect(op, 3)) return;

    uniWidth.setValue(cgl.currentTextureEffect.getCurrentSourceTexture().width);
    uniHeight.setValue(cgl.currentTextureEffect.getCurrentSourceTexture().height);
    const numPasses = inPasses.get();

    if (mask.get())cgl.setTexture(1, mask.get().tex);

    for (let i = 0; i < numPasses; i++)
    {
        cgl.pushShader(shader);

        uniPass.setValue(i / numPasses);

        // first pass
        if (dir === 0 || dir == 2)
        {
            cgl.currentTextureEffect.bind();
            cgl.setTexture(0, cgl.currentTextureEffect.getCurrentSourceTexture().tex);

            uniDirX.setValue(0.0);
            uniDirY.setValue(1.0 + (i * i));

            cgl.currentTextureEffect.finish();
        }

        // second pass
        if (dir === 0 || dir == 1)
        {
            cgl.currentTextureEffect.bind();
            cgl.setTexture(0, cgl.currentTextureEffect.getCurrentSourceTexture().tex);

            uniDirX.setValue(1.0 + (i * i));
            uniDirY.setValue(0.0);

            cgl.currentTextureEffect.finish();
        }

        cgl.popShader();
    }

    trigger.trigger();
};

}
};






// **************************************************************
// 
// Ops.Gl.ImageCompose.Flip
// 
// **************************************************************

Ops.Gl.ImageCompose.Flip= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"flip_frag":"IN vec2 texCoord;\nUNI sampler2D tex;\nUNI float x;\nUNI float y;\n\nvoid main()\n{\n   vec4 col=vec4(1.0,0.0,0.0,1.0);\n   col=texture(tex,vec2(abs(x-texCoord.x),abs(y-texCoord.y)));\n   outColor= col;\n}",};
const render = op.inTrigger("render");
const x = op.inBool("X");
const y = op.inBool("Y");
const trigger = op.outTrigger("trigger");

const cgl = op.patch.cgl;
const shader = new CGL.Shader(cgl, op.name, op);

shader.setSource(shader.getDefaultVertexShader(), attachments.flip_frag);

const uniTexture = new CGL.Uniform(shader, "t", "tex", 0);
const uniX = new CGL.Uniform(shader, "f", "x", x);
const uniY = new CGL.Uniform(shader, "f", "y", y);

render.onTriggered = function ()
{
    if (!CGL.TextureEffect.checkOpInEffect(op)) return;

    cgl.pushShader(shader);
    cgl.currentTextureEffect.bind();

    cgl.setTexture(0, cgl.currentTextureEffect.getCurrentSourceTexture().tex);

    cgl.currentTextureEffect.finish();
    cgl.popShader();

    trigger.trigger();
};

}
};






// **************************************************************
// 
// Ops.Local.Gl.ThinEdges
// 
// **************************************************************

Ops.Local.Gl.ThinEdges= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"thinedges_frag":"IN vec2 texCoord;\nUNI sampler2D tex;\nUNI vec2 px;\nUNI float low;\nUNI float high;\n\nfloat g(vec2 uv) { return dot(texture(tex, uv).rgb, vec3(0.299, 0.587, 0.114)); }\n\n// Sobel at uv: xy = gradient, magnitude = |gx| + |gy| (Canny's L1 norm), in 0..255*8 grey units\nvec2 sobel(vec2 uv)\n{\n    float tl = g(uv + vec2(-1., -1.) * px), t = g(uv + vec2(0., -1.) * px), tr = g(uv + vec2(1., -1.) * px);\n    float l  = g(uv + vec2(-1.,  0.) * px),                                  r  = g(uv + vec2(1.,  0.) * px);\n    float bl = g(uv + vec2(-1.,  1.) * px), b = g(uv + vec2(0.,  1.) * px), br = g(uv + vec2(1.,  1.) * px);\n    return vec2(-tl - 2. * l - bl + tr + 2. * r + br, -tl - 2. * t - tr + bl + 2. * b + br) * 255.;\n}\n\n// thinned edge strength at uv (0 where not the local maximum)\nfloat thin(vec2 uv)\n{\n    vec2 s = sobel(uv);\n    float m = abs(s.x) + abs(s.y);\n    vec2 d = m > 0. ? normalize(s) : vec2(0.);\n    vec2 sa = sobel(uv + d * px), sb = sobel(uv - d * px);\n    float ma = abs(sa.x) + abs(sa.y), mb = abs(sb.x) + abs(sb.y);\n    return (m >= ma && m >= mb) ? smoothstep(low, high, m) : 0.;\n}\n\nvoid main()\n{\n    // the website draws its edges 2 px wide: brightest of this pixel and its right/lower neighbours\n    float e = max(max(thin(texCoord), thin(texCoord + vec2(px.x, 0.))),\n                  max(thin(texCoord + vec2(0., px.y)), thin(texCoord + px)));\n    outColor = vec4(vec3(e), 1.);\n}\n",};
// Thin edges, like the website's picture (and OpenCV's Canny): Sobel, then
// keep a pixel only if it's the strongest along the edge's cross-direction,
// so every edge comes out one pixel wide. Low/High are Canny's thresholds in
// 0..255 grey units. cables' EdgeDetection skips the thinning step, which is
// why its lines come out thick and soft.
const
    render = op.inTrigger("Render"),
    inLow = op.inFloat("Low", 60),
    inHigh = op.inFloat("High", 160),
    trigger = op.outTrigger("Trigger");

const cgl = op.patch.cgl;
const shader = new CGL.Shader(cgl, op.name, op);
shader.setSource(shader.getDefaultVertexShader(), attachments.thinedges_frag);
const
    uniTex = new CGL.Uniform(shader, "t", "tex", 0),
    uniLow = new CGL.Uniform(shader, "f", "low", inLow),
    uniHigh = new CGL.Uniform(shader, "f", "high", inHigh),
    uniPx = new CGL.Uniform(shader, "2f", "px", 1 / 960, 1 / 540);

render.onTriggered = function ()
{
    if (!CGL.TextureEffect.checkOpInEffect(op, 3)) return;
    const src = cgl.currentTextureEffect.getCurrentSourceTexture();
    cgl.pushShader(shader);
    cgl.currentTextureEffect.bind();
    cgl.setTexture(0, src.tex);
    uniPx.setValue([1 / src.width, 1 / src.height]);
    cgl.currentTextureEffect.finish();
    cgl.popShader();
    trigger.trigger();
};

}
};






// **************************************************************
// 
// Ops.Gl.Shader.BasicMaterial_v3
// 
// **************************************************************

Ops.Gl.Shader.BasicMaterial_v3= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"basicmaterial_frag":"{{MODULES_HEAD}}\n\nIN vec2 texCoord;\n\n#ifdef VERTEX_COLORS\nIN vec4 vertCol;\n#endif\n\n#ifdef HAS_TEXTURES\n    IN vec2 texCoordOrig;\n    #ifdef HAS_TEXTURE_DIFFUSE\n        UNI sampler2D texDiffuse;\n    #endif\n    #ifdef HAS_TEXTURE_OPACITY\n        UNI sampler2D texOpacity;\n   #endif\n#endif\n\n///\n\nvoid main()\n{\n    {{MODULE_BEGIN_FRAG}}\n    vec4 col=color;\n\n\n    #ifdef HAS_TEXTURES\n        vec2 uv=texCoord;\n\n        #ifdef CROP_TEXCOORDS\n            if(uv.x<0.0 || uv.x>1.0 || uv.y<0.0 || uv.y>1.0) discard;\n        #endif\n\n        #ifdef HAS_TEXTURE_DIFFUSE\n            col=texture(texDiffuse,uv);\n\n            #ifdef COLORIZE_TEXTURE\n                col.r*=color.r;\n                col.g*=color.g;\n                col.b*=color.b;\n            #endif\n        #endif\n        col.a*=color.a;\n        #ifdef HAS_TEXTURE_OPACITY\n            #ifdef TRANSFORMALPHATEXCOORDS\n                uv=texCoordOrig;\n            #endif\n            #ifdef ALPHA_MASK_IR\n                col.a*=1.0-texture(texOpacity,uv).r;\n            #endif\n            #ifdef ALPHA_MASK_IALPHA\n                col.a*=1.0-texture(texOpacity,uv).a;\n            #endif\n            #ifdef ALPHA_MASK_ALPHA\n                col.a*=texture(texOpacity,uv).a;\n            #endif\n            #ifdef ALPHA_MASK_LUMI\n                col.a*=dot(vec3(0.2126,0.7152,0.0722), texture(texOpacity,uv).rgb);\n            #endif\n            #ifdef ALPHA_MASK_R\n                col.a*=texture(texOpacity,uv).r;\n            #endif\n            #ifdef ALPHA_MASK_G\n                col.a*=texture(texOpacity,uv).g;\n            #endif\n            #ifdef ALPHA_MASK_B\n                col.a*=texture(texOpacity,uv).b;\n            #endif\n            // #endif\n        #endif\n    #endif\n\n    {{MODULE_COLOR}}\n\n    #ifdef DISCARDTRANS\n        if(col.a<0.2) discard;\n    #endif\n\n    #ifdef VERTEX_COLORS\n        col*=vertCol;\n    #endif\n\n    outColor = col;\n}\n","basicmaterial_vert":"\n{{MODULES_HEAD}}\n\nOUT vec2 texCoord;\nOUT vec2 texCoordOrig;\n\nUNI mat4 projMatrix;\nUNI mat4 modelMatrix;\nUNI mat4 viewMatrix;\n\n#ifdef HAS_TEXTURES\nUNI vec4 texTransform;\n#endif\n\n#ifdef VERTEX_COLORS\n    in vec4 attrVertColor;\n    out vec4 vertCol;\n#endif\n\nvoid main()\n{\n    mat4 mMatrix=modelMatrix;\n    mat4 modelViewMatrix;\n\n    norm=attrVertNormal;\n    texCoordOrig=attrTexCoord;\n    texCoord=attrTexCoord;\n    #ifdef HAS_TEXTURES\n        texCoord.x=texCoord.x*texTransform.x+texTransform.z;\n        texCoord.y=(1.0-texCoord.y)*texTransform.y+texTransform.w;\n    #endif\n\n    #ifdef VERTEX_COLORS\n        vertCol=attrVertColor;\n    #endif\n\n    vec4 pos = vec4(vPosition, 1.0);\n\n    #ifdef BILLBOARD\n       vec3 position=vPosition;\n       modelViewMatrix=viewMatrix*modelMatrix;\n\n       gl_Position = projMatrix * modelViewMatrix * vec4((\n           position.x * vec3(\n               modelViewMatrix[0][0],\n               modelViewMatrix[1][0],\n               modelViewMatrix[2][0] ) +\n           position.y * vec3(\n               modelViewMatrix[0][1],\n               modelViewMatrix[1][1],\n               modelViewMatrix[2][1]) ), 1.0);\n    #endif\n\n    {{MODULE_VERTEX_POSITION}}\n\n    #ifndef BILLBOARD\n        modelViewMatrix=viewMatrix * mMatrix;\n\n        {{MODULE_VERTEX_MODELVIEW}}\n\n    #endif\n\n    // mat4 modelViewMatrix=viewMatrix*mMatrix;\n\n    #ifndef BILLBOARD\n        // gl_Position = projMatrix * viewMatrix * modelMatrix * pos;\n        gl_Position = projMatrix * modelViewMatrix * pos;\n    #endif\n}\n",};
const render = op.inTrigger("render");
const trigger = op.outTrigger("trigger");
const shaderOut = op.outObject("shader", null, "shader");

shaderOut.ignoreValueSerialize = true;

op.toWorkPortsNeedToBeLinked(render);
op.toWorkShouldNotBeChild("Ops.Gl.TextureEffects.ImageCompose", CABLES.Port.TYPE_FUNCTION);

const cgl = op.patch.cgl;
let diffuseTextureUniform = null;

const shader = new CGL.Shader(cgl, "basicmaterial", this);
shader.addAttribute({ "type": "vec3", "name": "vPosition" });
shader.addAttribute({ "type": "vec2", "name": "attrTexCoord" });
shader.addAttribute({ "type": "vec3", "name": "attrVertNormal", "nameFrag": "norm" });
shader.addAttribute({ "type": "float", "name": "attrVertIndex" });

shader.setModules(["MODULE_VERTEX_POSITION", "MODULE_COLOR", "MODULE_BEGIN_FRAG", "MODULE_VERTEX_MODELVIEW"]);

shader.setSource(attachments.basicmaterial_vert, attachments.basicmaterial_frag);

shaderOut.setRef(shader);

render.onTriggered = doRender;

// rgba colors
const r = op.inFloatSlider("r", Math.random());
const g = op.inFloatSlider("g", Math.random());
const b = op.inFloatSlider("b", Math.random());
const a = op.inFloatSlider("a", 1);
r.setUiAttribs({ "colorPick": true });

// const uniColor=new CGL.Uniform(shader,'4f','color',r,g,b,a);
const colUni = shader.addUniformFrag("4f", "color", r, g, b, a);
// diffuse outTexture

const diffuseTexture = op.inTexture("texture");
diffuseTexture.onChange = updateDiffuseTexture;

const colorizeTexture = op.inBool("colorizeTexture", false);
const vertexColors = op.inBool("Vertex Colors", false);

// opacity texture
const textureOpacity = op.inTexture("textureOpacity");
let textureOpacityUniform = null;

const alphaMaskSource = op.inSwitch("Alpha Mask Source", ["Luminance", "R", "G", "B", "A", "1-A", "1-R"], "Luminance");
alphaMaskSource.setUiAttribs({ "greyout": true });
textureOpacity.onChange = updateOpacity;

const texCoordAlpha = op.inBool("Opacity TexCoords Transform", false);
const discardTransPxl = op.inBool("Discard Transparent Pixels");

shader.uniformColorDiffuse = colUni; // todo remove in next versio

// texture coords
const
    diffuseRepeatX = op.inFloat("diffuseRepeatX", 1),
    diffuseRepeatY = op.inFloat("diffuseRepeatY", 1),
    diffuseOffsetX = op.inFloat("Tex Offset X", 0),
    diffuseOffsetY = op.inFloat("Tex Offset Y", 0),
    cropRepeat = op.inBool("Crop TexCoords", false);

const texTransUni = shader.addUniformFrag("4f", "texTransform", diffuseRepeatX, diffuseRepeatY, diffuseOffsetX, diffuseOffsetY);
const doBillboard = op.inBool("billboard", false);

shader.materialPropUniforms = {
    "diffuseColor": colUni,
    "texTransform": texTransUni,
    "diffuseTexture": diffuseTextureUniform
};

alphaMaskSource.onChange =
    doBillboard.onChange =
    discardTransPxl.onChange =
    texCoordAlpha.onChange =
    cropRepeat.onChange =
    vertexColors.onChange =
    colorizeTexture.onChange = updateDefines;

op.setPortGroup("Color", [r, g, b, a]);
op.setPortGroup("Color Texture", [diffuseTexture, vertexColors, colorizeTexture]);
op.setPortGroup("Opacity", [textureOpacity, alphaMaskSource, discardTransPxl, texCoordAlpha]);
op.setPortGroup("Texture Transform", [diffuseRepeatX, diffuseRepeatY, diffuseOffsetX, diffuseOffsetY, cropRepeat]);

updateOpacity();
updateDiffuseTexture();

op.preRender = function ()
{
    shader.bind();
    doRender();
    if (!shader) return;
};

function doRender()
{
    op.checkGraphicsApi();
    shader.popTextures();

    cgl.pushShader(shader);

    if (diffuseTextureUniform && diffuseTexture.get()) shader.pushTexture(diffuseTextureUniform, diffuseTexture.get().tex);
    if (textureOpacityUniform && textureOpacity.get()) shader.pushTexture(textureOpacityUniform, textureOpacity.get().tex);
    shader.materialPropUniforms.diffuseTexture = diffuseTextureUniform;
    shader.materialPropUniforms.texTransform = texTransUni;

    trigger.trigger();

    cgl.popShader();
}

function updateOpacity()
{
    if (textureOpacity.get())
    {
        if (textureOpacityUniform !== null) return;
        shader.removeUniform("texOpacity");
        shader.define("HAS_TEXTURE_OPACITY");
        if (!textureOpacityUniform) textureOpacityUniform = new CGL.Uniform(shader, "t", "texOpacity");
    }
    else
    {
        shader.removeUniform("texOpacity");
        shader.removeDefine("HAS_TEXTURE_OPACITY");
        textureOpacityUniform = null;
    }

    updateDefines();
}

function updateDiffuseTexture()
{
    if (diffuseTexture.get())
    {
        if (!shader.hasDefine("HAS_TEXTURE_DIFFUSE")) shader.define("HAS_TEXTURE_DIFFUSE");
        if (!diffuseTextureUniform) diffuseTextureUniform = new CGL.Uniform(shader, "t", "texDiffuse");

        shader.materialPropUniforms.diffuseTexture = diffuseTextureUniform;
    }
    else
    {
        shader.removeUniform("texDiffuse");
        shader.removeDefine("HAS_TEXTURE_DIFFUSE");
        diffuseTextureUniform = null;
    }
    updateUi();
}

function updateUi()
{
    const hasTexture = diffuseTexture.isLinked() || textureOpacity.isLinked();
    diffuseRepeatX.setUiAttribs({ "greyout": !hasTexture });
    diffuseRepeatY.setUiAttribs({ "greyout": !hasTexture });
    diffuseOffsetX.setUiAttribs({ "greyout": !hasTexture });
    diffuseOffsetY.setUiAttribs({ "greyout": !hasTexture });
    colorizeTexture.setUiAttribs({ "greyout": !hasTexture });

    alphaMaskSource.setUiAttribs({ "greyout": !textureOpacity.get() });
    texCoordAlpha.setUiAttribs({ "greyout": !textureOpacity.get() });

    let notUsingColor = true;
    notUsingColor = diffuseTexture.get() && !colorizeTexture.get();
    r.setUiAttribs({ "greyout": notUsingColor });
    g.setUiAttribs({ "greyout": notUsingColor });
    b.setUiAttribs({ "greyout": notUsingColor });
}

function updateDefines()
{
    shader.toggleDefine("VERTEX_COLORS", vertexColors.get());
    shader.toggleDefine("CROP_TEXCOORDS", cropRepeat.get());
    shader.toggleDefine("COLORIZE_TEXTURE", colorizeTexture.get());
    shader.toggleDefine("TRANSFORMALPHATEXCOORDS", texCoordAlpha.get());
    shader.toggleDefine("DISCARDTRANS", discardTransPxl.get());
    shader.toggleDefine("BILLBOARD", doBillboard.get());

    shader.toggleDefine("ALPHA_MASK_ALPHA", alphaMaskSource.get() == "A");
    shader.toggleDefine("ALPHA_MASK_IALPHA", alphaMaskSource.get() == "1-A");
    shader.toggleDefine("ALPHA_MASK_IR", alphaMaskSource.get() == "1-R");
    shader.toggleDefine("ALPHA_MASK_LUMI", alphaMaskSource.get() == "Luminance");
    shader.toggleDefine("ALPHA_MASK_R", alphaMaskSource.get() == "R");
    shader.toggleDefine("ALPHA_MASK_G", alphaMaskSource.get() == "G");
    shader.toggleDefine("ALPHA_MASK_B", alphaMaskSource.get() == "B");
    updateUi();
}

}
};






// **************************************************************
// 
// Ops.Graphics.Meshes.Rectangle_v4
// 
// **************************************************************

Ops.Graphics.Meshes.Rectangle_v4= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    render = op.inTrigger("render"),
    doRender = op.inBool("Render Mesh", true),
    width = op.inFloat("width", 1),
    height = op.inFloat("height", 1),
    pivotX = op.inSwitch("pivot x", ["left", "center", "right"], "center"),
    pivotY = op.inSwitch("pivot y", ["top", "center", "bottom"], "center"),
    axis = op.inSwitch("axis", ["xy", "xz"], "xy"),
    flipTcX = op.inBool("Flip TexCoord X", false),
    flipTcY = op.inBool("Flip TexCoord Y", true),
    nColumns = op.inInt("num columns", 1),
    nRows = op.inInt("num rows", 1),
    trigger = op.outTrigger("trigger"),
    geomOut = op.outObject("geometry", null, "geometry");

geomOut.ignoreValueSerialize = true;

const geom = new CG.Geometry("rectangle");

doRender.setUiAttribs({ "title": "Render" });
render.setUiAttribs({ "title": "Trigger" });
trigger.setUiAttribs({ "title": "Next" });
op.setPortGroup("Pivot", [pivotX, pivotY, axis]);
op.setPortGroup("Size", [width, height]);
op.setPortGroup("Structure", [nColumns, nRows]);
op.toWorkPortsNeedToBeLinked(render);
op.toWorkShouldNotBeChild("Ops.Gl.TextureEffects.ImageCompose", CABLES.Port.TYPE_TRIGGER);

const AXIS_XY = 0;
const AXIS_XZ = 1;

let curAxis = AXIS_XY;
let mesh = null;
let needsRebuild = true;
let doScale = true;

const vScale = vec3.create();
vec3.set(vScale, 1, 1, 1);

axis.onChange =
    pivotX.onChange =
    pivotY.onChange =
    flipTcX.onChange =
    flipTcY.onChange =
    nRows.onChange =
    nColumns.onChange = rebuildLater;
updateScale();

doRender.onChange = () =>
{
    op.setUiAttrib({ "extendTitle": doRender.get() ? "" : "X" });
};

width.onChange =
    height.onChange =
    () =>
    {
        if (doScale) updateScale();
        else needsRebuild = true;
    };

function updateScale()
{
    if (curAxis === AXIS_XY) vec3.set(vScale, width.get(), height.get(), 1);
    if (curAxis === AXIS_XZ) vec3.set(vScale, width.get(), 1, height.get());
}

geomOut.onLinkChanged = () =>
{
    doScale = !geomOut.isLinked();
    updateScale();
    needsRebuild = true;
};

function rebuildLater()
{
    needsRebuild = true;
}

render.onTriggered = () =>
{
    if (needsRebuild) rebuild();
    const cg = op.patch.cg;
    if (cg && mesh && doRender.get())
    {
        if (doScale)
        {
            cg.pushModelMatrix();
            mat4.scale(cg.mMatrix, cg.mMatrix, vScale);
        }

        mesh.render(cg.getShader());

        if (doScale) cg.popModelMatrix();
    }

    trigger.trigger();
};

op.onDelete = function () { if (mesh) mesh.dispose(); };

function rebuild()
{
    if (axis.get() == "xy") curAxis = AXIS_XY;
    if (axis.get() == "xz") curAxis = AXIS_XZ;

    updateScale();
    let w = width.get();
    let h = height.get();

    if (doScale) w = h = 1;

    let x = 0;
    let y = 0;

    if (pivotX.get() == "center") x = 0;
    else if (pivotX.get() == "right") x = -w / 2;
    else if (pivotX.get() == "left") x = +w / 2;

    if (pivotY.get() == "center") y = 0;
    else if (pivotY.get() == "top") y = -h / 2;
    else if (pivotY.get() == "bottom") y = +h / 2;

    const numRows = Math.max(1, Math.round(nRows.get()));
    const numColumns = Math.max(1, Math.round(nColumns.get()));

    const stepColumn = w / numColumns;
    const stepRow = h / numRows;

    const indices = [];
    const tc = new Float32Array((numColumns + 1) * (numRows + 1) * 2);
    const verts = new Float32Array((numColumns + 1) * (numRows + 1) * 3);
    const norms = new Float32Array((numColumns + 1) * (numRows + 1) * 3);
    const tangents = new Float32Array((numColumns + 1) * (numRows + 1) * 3);
    const biTangents = new Float32Array((numColumns + 1) * (numRows + 1) * 3);

    let idxTc = 0;
    let idxVert = 0;
    let idxNorms = 0;
    let idxTangent = 0;
    let idxBiTangent = 0;

    for (let r = 0; r <= numRows; r++)
    {
        for (let c = 0; c <= numColumns; c++)
        {
            verts[idxVert++] = c * stepColumn - w / 2 + x;
            if (curAxis == AXIS_XZ) verts[idxVert++] = 0;
            verts[idxVert++] = r * stepRow - h / 2 + y;

            if (curAxis == AXIS_XY) verts[idxVert++] = 0;

            tc[idxTc++] = c / numColumns;
            tc[idxTc++] = r / numRows;

            if (curAxis == AXIS_XY) // default
            {
                norms[idxNorms++] = 0;
                norms[idxNorms++] = 0;
                norms[idxNorms++] = 1;

                tangents[idxTangent++] = 1;
                tangents[idxTangent++] = 0;
                tangents[idxTangent++] = 0;

                biTangents[idxBiTangent++] = 0;
                biTangents[idxBiTangent++] = 1;
                biTangents[idxBiTangent++] = 0;
            }
            else if (curAxis == AXIS_XZ)
            {
                norms[idxNorms++] = 0;
                norms[idxNorms++] = 1;
                norms[idxNorms++] = 0;

                biTangents[idxBiTangent++] = 0;
                biTangents[idxBiTangent++] = 0;
                biTangents[idxBiTangent++] = 1;
            }
        }
    }

    indices.length = numColumns * numRows * 6;
    let idx = 0;

    for (let c = 0; c < numColumns; c++)
    {
        for (let r = 0; r < numRows; r++)
        {
            const ind = c + (numColumns + 1) * r;
            const v1 = ind;
            const v2 = ind + 1;
            const v3 = ind + numColumns + 1;
            const v4 = ind + 1 + numColumns + 1;

            if (curAxis == AXIS_XY) // default
            {
                indices[idx++] = v1;
                indices[idx++] = v2;
                indices[idx++] = v3;

                indices[idx++] = v3;
                indices[idx++] = v2;
                indices[idx++] = v4;
            }
            else
            if (curAxis == AXIS_XZ)
            {
                indices[idx++] = v1;
                indices[idx++] = v3;
                indices[idx++] = v2;

                indices[idx++] = v2;
                indices[idx++] = v3;
                indices[idx++] = v4;
            }
        }
    }

    if (flipTcY.get())
        for (let i = 0; i < tc.length; i += 2) tc[i + 1] = 1.0 - tc[i + 1];
    if (flipTcX.get())
        for (let i = 0; i < tc.length; i += 2) tc[i] = 1.0 - tc[i];

    geom.clear();
    geom.vertices = verts;
    geom.texCoords = tc;
    geom.verticesIndices = indices;
    geom.vertexNormals = norms;
    geom.tangents = tangents;
    geom.biTangents = biTangents;

    if (op.patch.cg)
        if (!mesh) mesh = op.patch.cg.createMesh(geom, { "opId": op.id });
        else mesh.setGeom(geom);

    geomOut.setRef(geom);
    needsRebuild = false;
}

}
};






// **************************************************************
// 
// Ops.Gl.Meshes.SimpleSpline_v2
// 
// **************************************************************

Ops.Gl.Meshes.SimpleSpline_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    render = op.inTrigger("Render"),
    inPoints = op.inArray("Points"),
    numPoints = op.inInt("Num Points"),
    strip = op.inBool("Line Strip", true),
    texCoords = op.inSwitch("TexCoords", ["0", "0-1", "Random", "Fill"], "0"),
    inTexCoords = op.inArray("TexCoords Array"),
    inVertCols = op.inArray("Vertex Colors"),
    next = op.outTrigger("Next"),
    outGeom = op.outObject("Geometry");

const cgl = op.patch.cgl;
const geom = new CGL.Geometry("simplespline");
outGeom.setRef(geom);

geom.vertices = [0, 0, 0, 0, 0, 0, 0, 0, 0];
let mesh = new CGL.Mesh(cgl, geom);
let buff = new Float32Array();
let bufTexCoord = new Float32Array();
let bufNorms = new Float32Array();
let needsRebuild = true;
let attr;
let currentTexCoords = "";

inVertCols.onChange =
inTexCoords.onChange =
texCoords.onChange =
    numPoints.onChange =
    inPoints.onChange =
    function () { needsRebuild = true; };

op.toWorkPortsNeedToBeLinked(inPoints);

op.onDelete = function () { if (mesh)mesh.dispose(); };

function rebuild()
{
    const points = inPoints.get() || [];
    const newLength = points.length;

    if (!(points instanceof Float32Array))
    {
        if (newLength != buff.length)
        {
            buff = new Float32Array(newLength);
            bufNorms = new Float32Array(newLength);
            mesh.setAttribute(CGL.SHADERVAR_VERTEX_NORMAL, bufNorms, 3);

            buff.set(points);
        }
        else
        {
            buff.set(points);
        }
    }
    else
    {
        buff = points;
    }

    attr = mesh.setAttribute(CGL.SHADERVAR_VERTEX_POSITION, buff, 3);
    geom.vertices = points;

    op.setUiError("wrongvcnum", null);

    if (inVertCols.get())
    {
        if (inVertCols.get().length / 4 != buff.length / 3) op.setUiError("wrongvcnum", "vertex color array length is wrong. should be " + buff.length / 3 * 4);
        const attrVc = mesh.setAttribute(CGL.SHADERVAR_VERTEX_COLOR, inVertCols.get(), 4);
    }

    const numTc = (newLength / 3) * 2;

    op.setUiError("wrongtcnum", null);

    if (inTexCoords.get())
    {
        const intc = inTexCoords.get();
        if (intc.length / 2 != buff.length / 3) op.setUiError("wrongtcnum", "texcoord array length is wrong. should be " + buff.length / 3 * 2);

        const attrTc = mesh.setAttribute(CGL.SHADERVAR_VERTEX_TEXCOORD, intc, 2);
    }
    else
    if (currentTexCoords != texCoords.get() || mesh.getAttribute(CGL.SHADERVAR_VERTEX_TEXCOORD).numItems != numTc / 2)
    {
        currentTexCoords = texCoords.get();

        if (bufTexCoord.length != numTc) bufTexCoord = new Float32Array(numTc);

        if (texCoords.get() == "0-1")
        {
            for (let i = 0; i < numTc; i += 2)
            {
                bufTexCoord[i] = i / numTc;
                bufTexCoord[i + 1] = 0.5;
            }
        }
        else if (texCoords.get() == "Fill")
        {
            const sizel = Math.sqrt(numTc / 2);

            let idx = 0;
            for (let j = 0; j < sizel; j++)
            {
                for (let i = 0; i < sizel; i++)
                {
                    idx++;
                    bufTexCoord[idx * 2 + 0] = i / sizel;
                    bufTexCoord[idx * 2 + 1] = j / sizel;
                }
            }
        }
        else if (texCoords.get() == "Random")
        {
            for (let i = 0; i < numTc; i += 2)
            {
                bufTexCoord[i] = Math.random();
                bufTexCoord[i + 1] = Math.random();
            }
        }
        else
        {
            for (let i = 0; i < numTc; i += 2)
            {
                bufTexCoord[i] = 0;
                bufTexCoord[i + 1] = 0;
            }
        }
        const attrTc = mesh.setAttribute(CGL.SHADERVAR_VERTEX_TEXCOORD, bufTexCoord, 2);
        geom.texCoords = points;
    }

    outGeom.setRef(geom);
    needsRebuild = false;
}

render.onTriggered = function ()
{
    if (!inPoints.get()) return;

    if (needsRebuild)rebuild();
    const shader = cgl.getShader();
    if (!shader) return;

    const oldPrim = shader.glPrimitive;
    if (strip.get()) shader.glPrimitive = cgl.gl.LINE_STRIP; // LINE_LOOP
    else shader.glPrimitive = cgl.gl.LINES;

    if (attr)
        if (numPoints.get() <= 0)attr.numItems = buff.length / 3;
        else attr.numItems = Math.min(numPoints.get(), buff.length / 3);

    if (mesh && buff.length !== 0) mesh.render(shader);

    shader.glPrimitive = oldPrim;

    next.trigger();
};

}
};






// **************************************************************
// 
// Ops.Gl.Shader.PointMaterial_v6
// 
// **************************************************************

Ops.Gl.Shader.PointMaterial_v6= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"pointmat_frag":"\n{{MODULES_HEAD}}\n\nUNI vec4 color;\nUNI float atlasNumX;\n\n// IN vec2 pointCoord;\nIN float ps;\nIN vec2 texCoord;\n\n#ifdef HAS_TEXTURE_DIFFUSE\n    UNI sampler2D diffTex;\n#endif\n#ifdef HAS_TEXTURE_MASK\n    UNI sampler2D texMask;\n#endif\n#ifdef HAS_TEXTURE_COLORIZE\n    IN vec4 colorize;\n#endif\n#ifdef HAS_TEXTURE_OPACITY\n    IN float opacity;\n#endif\n\n#ifdef HAS_TEXTURE_ROT\n    UNI sampler2D texRot;\n#endif\n\n\n#ifdef USE_ATLAS\n    IN float randAtlas;\n    #ifdef HAS_TEXTURE_ATLASLOOKUP\n        UNI sampler2D texAtlasLookup;\n    #endif\n#endif\n\n\n#ifdef VERTEX_COLORS\n    IN vec4 vertexColor;\n#endif\n\nvec3 lumcoeff = vec3(0.299,0.587,0.114);\n\n#define PI 3.14159265\n#define TAU (2.0*PI)\n\nvoid pR(inout vec2 p, float a)\n{\n\tp = cos(a)*p + sin(a)*vec2(p.y, -p.x);\n}\n\n\nvoid main()\n{\n    #ifdef FLIP_TEX\n        vec2 pointCoord=vec2(gl_PointCoord.x,(1.0-gl_PointCoord.y));\n    #endif\n    #ifndef FLIP_TEX\n        vec2 pointCoord=gl_PointCoord;\n    #endif\n\n    #ifdef HAS_TEXTURE_ROT\n        float r=texture(texRot,texCoord).r;\n        pointCoord-=vec2(0.5);\n        pR(pointCoord,r*TAU);\n        pointCoord+=vec2(0.5);\n    #endif\n\n    vec2 origPointCoord=pointCoord;\n\n\n    #ifdef USE_ATLAS\n\n        float atlasIdx=randAtlas;\n\n        #ifdef HAS_TEXTURE_ATLASLOOKUP\n            atlasIdx=texture(texAtlasLookup,texCoord).r;\n        #endif\n\n        float anx=min(0.0001,atlasNumX);\n        #ifdef ATLAS_XFADE\n            vec2 pointCoord2=vec2(origPointCoord);\n            pointCoord2.x=origPointCoord.x/anx+ceil(atlasIdx)*(1.0/anx);\n        #endif\n\n        pointCoord.x=origPointCoord.x/anx+floor(atlasIdx)*(1.0/anx);\n\n\n    #endif\n\n    {{MODULE_BEGIN_FRAG}}\n\n    if(ps<1.0)discard;\n\n    vec4 col=color;\n\n    #ifdef HAS_TEXTURE_MASK\n        float mask;\n        #ifdef TEXTURE_MASK_R\n            mask=texture(texMask,pointCoord).r;\n        #endif\n        #ifdef TEXTURE_MASK_A\n            mask=texture(texMask,pointCoord).a;\n        #endif\n        #ifdef TEXTURE_MASK_LUMI\n        \tmask = dot(texture(texMask,pointCoord).rgb, lumcoeff);\n        #endif\n\n        #ifdef USE_ATLAS\n            #ifdef ATLAS_XFADE\n                float mask2=texture(texMask,pointCoord2).r;\n\n                #ifdef TEXTURE_MASK_A\n                    mask2=texture(texMask,pointCoord2).a;\n                #endif\n                #ifdef TEXTURE_MASK_LUMI\n                \tmask2 = dot(texture(texMask,pointCoord2).rgb, lumcoeff);\n                #endif\n\n                mask=mix(mask,mask2,fract(atlasIdx));\n            #endif\n        #endif\n    #endif\n\n    #ifdef HAS_TEXTURE_DIFFUSE\n\n        col=texture(diffTex,pointCoord);\n\n        #ifdef USE_ATLAS\n            #ifdef ATLAS_XFADE\n                vec4 col2=texture(diffTex,pointCoord2);\n                col=mix(col,col2,fract(atlasIdx));\n            #endif\n        #endif\n\n        #ifdef COLORIZE_TEXTURE\n            col.rgb*=color.rgb;\n        #endif\n    #endif\n\n    col.a*=color.a;\n\n\n    #ifdef MAKE_ROUND\n\n        #ifndef MAKE_ROUNDAA\n            if ((gl_PointCoord.x-0.5)*(gl_PointCoord.x-0.5) + (gl_PointCoord.y-0.5)*(gl_PointCoord.y-0.5) > 0.25) discard; //col.a=0.0;\n        #endif\n\n        #ifdef MAKE_ROUNDAA\n            float circ=(gl_PointCoord.x-0.5)*(gl_PointCoord.x-0.5) + (gl_PointCoord.y-0.5)*(gl_PointCoord.y-0.5);\n\n            float a=smoothstep(0.25,0.25-fwidth(gl_PointCoord.x),circ);\n            if(a==0.0)discard;\n            col.a=a*color.a;\n        #endif\n    #endif\n\n    #ifdef HAS_TEXTURE_COLORIZE\n        col*=colorize;\n    #endif\n\n    #ifdef TEXTURE_COLORIZE_MUL\n        col*=color;\n    #endif\n\n    #ifdef HAS_TEXTURE_MASK\n        col.a*=mask;\n    #endif\n\n    #ifdef HAS_TEXTURE_OPACITY\n        col.a*=opacity;\n    #endif\n\n    #ifdef VERTEX_COLORS\n        col.rgb = vertexColor.rgb;\n        col.a *= vertexColor.a;\n    #endif\n\n    if (col.a <= 0.0) discard;\n\n    #ifdef HAS_TEXTURE_COLORIZE\n        col*=colorize;\n    #endif\n\n    {{MODULE_COLOR}}\n\n\n    outColor = col;\n}\n","pointmat_vert":"{{MODULES_HEAD}}\n\nIN vec3 vPosition;\nIN vec2 attrTexCoord;\nIN vec3 attrVertNormal;\nIN vec3 attrTangent;\nIN vec3 attrBiTangent;\nIN float attrPointSize;\n\n#ifdef VERTEX_COLORS\n    IN vec4 attrVertColor;\n    OUT vec4 vertexColor;\n#endif\n\nOUT vec3 norm;\nOUT float ps;\nOUT vec2 texCoord;\n\n#ifdef HAS_TEXTURES\n#endif\n\n#ifdef HAS_TEXTURE_COLORIZE\n   UNI sampler2D texColorize;\n   OUT vec4 colorize;\n#endif\n#ifdef HAS_TEXTURE_OPACITY\n    UNI sampler2D texOpacity;\n    OUT float opacity;\n#endif\n#ifdef HAS_TEXTURE_POINTSIZE\n   UNI sampler2D texPointSize;\n   UNI float texPointSizeMul;\n#endif\n\nUNI mat4 projMatrix;\nUNI mat4 modelMatrix;\nUNI mat4 viewMatrix;\n\nUNI float pointSize;\nUNI vec3 camPos;\n\nUNI float canvasWidth;\nUNI float canvasHeight;\nUNI float camDistMul;\nUNI float randomSize;\nUNI float minPointSize;\nUNI float pixelRatio;\n\nIN float attrVertIndex;\n\nUNI float atlasNumX;\n\n#ifdef USE_ATLAS\n    OUT float randAtlas;\n#endif\n\nfloat rand(float n){return fract(sin(n) * 5711.5711123);}\n\n#define POINTMATERIAL\n\nvoid main()\n{\n    norm=attrVertNormal;\n    #ifdef PIXELSIZE\n        float psMul=1.0;\n    #endif\n\n    #ifndef PIXELSIZE\n        float psMul=sqrt(canvasWidth/canvasHeight)+0.00000000001;\n    #endif\n\n    #ifdef USE_ATLAS\n        randAtlas=atlasNumX*rand(attrVertIndex+vPosition.x);\n    #endif\n\n    vec3 tangent=attrTangent;\n    vec3 bitangent=attrBiTangent;\n\n\n    #ifdef VERTEX_COLORS\n        vertexColor=attrVertColor;\n    #endif\n\n    // #ifdef HAS_TEXTURES\n        texCoord=attrTexCoord;\n    // #endif\n\n    #ifdef HAS_TEXTURE_OPACITY\n        // opacity=texture(texOpacity,vec2(rand(attrVertIndex+texCoord.x*texCoord.y+texCoord.y+texCoord.x),rand(texCoord.y*texCoord.x-texCoord.x-texCoord.y-attrVertIndex))).r;\n        opacity=texture(texOpacity,texCoord).r;\n    #endif\n\n\n    #ifdef HAS_TEXTURE_COLORIZE\n        #ifdef RANDOM_COLORIZE\n            colorize=texture(texColorize,vec2(rand(attrVertIndex+texCoord.x*texCoord.y+texCoord.y+texCoord.x),rand(texCoord.y*texCoord.x-texCoord.x-texCoord.y-attrVertIndex)));\n        #endif\n        #ifndef RANDOM_COLORIZE\n            colorize=texture(texColorize,texCoord);\n        #endif\n    #endif\n\n\n\n\n\n    mat4 mMatrix=modelMatrix;\n    vec4 pos = vec4( vPosition, 1. );\n\n    gl_PointSize=0.0;\n\n    {{MODULE_VERTEX_POSITION}}\n\n    vec4 model=mMatrix * pos;\n\n    psMul+=rand(texCoord.x*texCoord.y+texCoord.y*3.0+texCoord.x*2.0+attrVertIndex)*randomSize;\n\n    float addPointSize=0.0;\n    #ifdef HAS_TEXTURE_POINTSIZE\n\n        #ifdef POINTSIZE_CHAN_R\n            addPointSize=texture(texPointSize,texCoord).r;\n        #endif\n        #ifdef POINTSIZE_CHAN_G\n            addPointSize=texture(texPointSize,texCoord).g;\n        #endif\n        #ifdef POINTSIZE_CHAN_B\n            addPointSize=texture(texPointSize,texCoord).b;\n        #endif\n\n        #ifdef DOTSIZEREMAPABS\n            addPointSize=1.0-(distance(addPointSize,0.5)*2.0);\n            addPointSize=addPointSize*addPointSize*addPointSize*2.0;\n        #endif\n\n        addPointSize*=texPointSizeMul;\n\n    #endif\n\n    ps=0.0;\n    #ifndef SCALE_BY_DISTANCE\n        ps = (pointSize+addPointSize+attrPointSize) * psMul;\n    #endif\n    #ifdef SCALE_BY_DISTANCE\n        float cameraDist = distance(model.xyz, camPos);\n        ps = ( (pointSize+addPointSize+attrPointSize) / cameraDist) * psMul;\n    #endif\n    ps=max(minPointSize,ps);\n    ps*=pixelRatio;\n\n    gl_PointSize += ps;\n\n\n    gl_Position = projMatrix * viewMatrix * model;\n}\n",};
const cgl = op.patch.cgl;

const
    render = op.inTrigger("render"),
    pointSize = op.inFloat("PointSize", 3),
    inPixelSize = op.inBool("Size in Pixels", false),
    randomSize = op.inFloat("Random Size", 0),
    makeRound = op.inBool("Round", true),
    makeRoundAA = op.inBool("Round Antialias", false),
    doScale = op.inBool("Scale by Distance", false),
    r = op.inFloatSlider("r", Math.random()),
    g = op.inFloatSlider("g", Math.random()),
    b = op.inFloatSlider("b", Math.random()),
    a = op.inFloatSlider("a", 1),
    vertCols = op.inBool("Vertex Colors", false),
    texture = op.inTexture("texture"),
    textureMulColor = op.inBool("Colorize Texture"),
    textureMask = op.inTexture("Texture Mask"),
    texMaskChan = op.inSwitch("Mask Channel", ["R", "A", "Luminance"], "R"),
    textureColorize = op.inTexture("Texture Colorize"),
    colorizeRandom = op.inBool("Colorize Randomize", false),
    textureOpacity = op.inTexture("Texture Opacity"),
    texturePointSize = op.inTexture("Texture Point Size"),
    texturePointSizeChannel = op.inSwitch("Point Size Channel", ["R", "G", "B"], "R"),
    texturePointSizeMul = op.inFloat("Texture Point Size Mul", 1),
    texturePointSizeMap = op.inSwitch("Map Size 0", ["Black", "Grey"], "Black"),
    flipTex = op.inBool("Flip Texture", false),

    inAtlasXFade = op.inBool("Atlas Cross Fade", false),
    inAtlasRepeatX = op.inFloat("Atlas Repeat X ", 1),
    inAtlasLookupTex = op.inTexture("Atlas Lookup"),
    inRotTex = op.inTexture("Rotate Texture"),
    minPointSize = op.inFloat("Min Point Size", 0),

    trigger = op.outTrigger("trigger"),
    shaderOut = op.outObject("shader", null, "shader");

op.setPortGroup("Texture", [texture, textureMulColor, textureMask, texMaskChan, textureColorize, textureOpacity, colorizeRandom]);
op.setPortGroup("Color", [r, g, b, a, vertCols]);
op.setPortGroup("Size", [pointSize, randomSize, makeRound, makeRoundAA, doScale, inPixelSize, texturePointSize, texturePointSizeMul, texturePointSizeChannel, texturePointSizeMap]);

op.setPortGroup("Atlas", [inAtlasRepeatX, inAtlasLookupTex, inAtlasXFade]);

r.setUiAttribs({ "colorPick": true });

const shader = new CGL.Shader(cgl, "PointMaterial", this);
shader.setModules(["MODULE_VERTEX_POSITION", "MODULE_COLOR", "MODULE_BEGIN_FRAG"]);
shader.define("MAKE_ROUND");

op.toWorkPortsNeedToBeLinked(render);

const
    uniPointSize = new CGL.Uniform(shader, "f", "pointSize", pointSize),
    texturePointSizeMulUniform = new CGL.Uniform(shader, "f", "texPointSizeMul", texturePointSizeMul),
    uniRandomSize = new CGL.Uniform(shader, "f", "randomSize", randomSize),
    uniMinPointSize = new CGL.Uniform(shader, "f", "minPointSize", minPointSize),
    uniColor = new CGL.Uniform(shader, "4f", "color", r, g, b, a),
    uniRandAtlasX = new CGL.Uniform(shader, "f", "atlasNumX", inAtlasRepeatX),
    uniDpr = new CGL.Uniform(shader, "f", "pixelRatio", 1),
    uniWidth = new CGL.Uniform(shader, "f", "canvasWidth", cgl.canvasWidth),
    uniHeight = new CGL.Uniform(shader, "f", "canvasHeight", cgl.canvasHeight),
    textureUniform = new CGL.Uniform(shader, "t", "diffTex"),
    textureColorizeUniform = new CGL.Uniform(shader, "t", "texColorize"),
    textureOpacityUniform = new CGL.Uniform(shader, "t", "texOpacity"),
    textureColoPointSize = new CGL.Uniform(shader, "t", "texPointSize"),
    texturePointSizeUniform = new CGL.Uniform(shader, "t", "texPointSize"),
    textureMaskUniform = new CGL.Uniform(shader, "t", "texMask"),
    textureAtlasLookupUniform = new CGL.Uniform(shader, "t", "texAtlasLookup"),
    texRotUni = new CGL.Uniform(shader, "t", "texRot");

shader.setSource(attachments.pointmat_vert, attachments.pointmat_frag);
shader.glPrimitive = cgl.gl.POINTS;
shaderOut.setRef(shader);
shaderOut.ignoreValueSerialize = true;

doScale.onChange =
    inAtlasRepeatX.onChange =
    makeRound.onChange =
    makeRoundAA.onChange =
    texture.onChange =
    textureColorize.onChange =
    textureMask.onChange =
    colorizeRandom.onChange =
    flipTex.onChange =
    texMaskChan.onChange =
    inPixelSize.onChange =
    textureOpacity.onChange =
    texturePointSize.onChange =
    texturePointSizeMap.onChange =
    texturePointSizeChannel.onChange =
    textureMulColor.onChange =
    inAtlasLookupTex.onLinkChanged =
    inRotTex.onLinkChanged =
    vertCols.onChange = updateDefines;

render.onTriggered = doRender;
updateUi();

op.preRender = function ()
{
    if (shader)shader.bind();
    doRender();
};

function doRender()
{
    uniWidth.setValue(cgl.canvasWidth);
    uniHeight.setValue(cgl.canvasHeight);
    op.checkGraphicsApi();

    cgl.pushShader(shader);
    shader.popTextures();
    if (texture.get() && !texture.get().deleted) shader.pushTexture(textureUniform, texture.get());
    if (textureMask.get()) shader.pushTexture(textureMaskUniform, textureMask.get());
    if (textureColorize.get()) shader.pushTexture(textureColorizeUniform, textureColorize.get());
    if (textureOpacity.get()) shader.pushTexture(textureOpacityUniform, textureOpacity.get());
    if (texturePointSize.get()) shader.pushTexture(texturePointSizeUniform, texturePointSize.get());
    if (inAtlasLookupTex.get()) shader.pushTexture(textureAtlasLookupUniform, inAtlasLookupTex.get());
    if (inRotTex.get()) shader.pushTexture(texRotUni, inRotTex.get());

    uniDpr.set(cgl.pixelDensity);

    trigger.trigger();

    cgl.popShader();
}

function useAtlas()
{
    return inAtlasRepeatX.get() > 1 || inAtlasLookupTex.isLinked();
}

function updateUi()
{
    // inAtlasRepeatX.setUiAttribs({ "greyout": !useAtlas() });
    texMaskChan.setUiAttribs({ "greyout": !textureMask.isLinked() });

    texturePointSizeChannel.setUiAttribs({ "greyout": !texturePointSize.isLinked() });
    texturePointSizeMul.setUiAttribs({ "greyout": !texturePointSize.isLinked() });
    texturePointSizeMap.setUiAttribs({ "greyout": !texturePointSize.isLinked() });
}

function updateDefines()
{
    shader.toggleDefine("USE_ATLAS", useAtlas());

    shader.toggleDefine("SCALE_BY_DISTANCE", doScale.get());
    shader.toggleDefine("MAKE_ROUND", makeRound.get());
    shader.toggleDefine("MAKE_ROUNDAA", makeRoundAA.get());

    shader.toggleDefine("ATLAS_XFADE", inAtlasXFade.get());

    shader.toggleDefine("VERTEX_COLORS", vertCols.get());
    shader.toggleDefine("RANDOM_COLORIZE", colorizeRandom.get());
    shader.toggleDefine("HAS_TEXTURE_DIFFUSE", texture.get());
    shader.toggleDefine("HAS_TEXTURE_MASK", textureMask.isLinked());
    shader.toggleDefine("HAS_TEXTURE_COLORIZE", textureColorize.isLinked());
    shader.toggleDefine("HAS_TEXTURE_OPACITY", textureOpacity.isLinked());
    shader.toggleDefine("HAS_TEXTURE_POINTSIZE", texturePointSize.isLinked());
    shader.toggleDefine("HAS_TEXTURE_ATLASLOOKUP", inAtlasLookupTex.isLinked());
    shader.toggleDefine("HAS_TEXTURE_ROT", inRotTex.isLinked());

    shader.toggleDefine("TEXTURE_COLORIZE_MUL", textureMulColor.get());

    shader.toggleDefine("FLIP_TEX", flipTex.get());
    shader.toggleDefine("TEXTURE_MASK_R", texMaskChan.get() == "R");
    shader.toggleDefine("TEXTURE_MASK_A", texMaskChan.get() == "A");
    shader.toggleDefine("TEXTURE_MASK_LUMI", texMaskChan.get() == "Luminance");
    shader.toggleDefine("PIXELSIZE", inPixelSize.get());

    shader.toggleDefine("POINTSIZE_CHAN_R", texturePointSizeChannel.get() == "R");
    shader.toggleDefine("POINTSIZE_CHAN_G", texturePointSizeChannel.get() == "G");
    shader.toggleDefine("POINTSIZE_CHAN_B", texturePointSizeChannel.get() == "B");

    shader.toggleDefine("DOTSIZEREMAPABS", texturePointSizeMap.get() == "Grey");
    updateUi();
}

}
};






// **************************************************************
// 
// Ops.Gl.Meshes.PointCloudFromArray_v2
// 
// **************************************************************

Ops.Gl.Meshes.PointCloudFromArray_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    exe = op.inTrigger("exe"),
    arr = op.inArray("Array", 3),
    numPoints = op.inInt("Num Points"),
    outTrigger = op.outTrigger("Trigger out"),
    outGeom = op.outObject("Geometry"),
    pTexCoordRand = op.inBool("Scramble Texcoords", true),
    seed = op.inFloat("Seed", 1),
    inCoords = op.inArray("Coordinates", 2),
    inPointSizes = op.inArray("Point sizes", 1),
    vertCols = op.inArray("Vertex Colors", 4);

op.toWorkPortsNeedToBeLinked(arr, exe);
op.setPortGroup("Texture Coordinates", [pTexCoordRand, seed, inCoords]);

const cgl = op.patch.cgl;
const geom = new CGL.Geometry("pointcloudfromarray");
let deactivated = false;
let mesh = null;
let texCoords = [];
let needsRebuild = true;
let showingError = false;

arr.setUiAttribs({ "title": "Positions" });
inCoords.setUiAttribs({ "title": "Texture Coordinates" });

op.onDelete = disposeMesh;

inCoords.onChange =
    pTexCoordRand.onChange = updateTexCoordsPorts;
vertCols.onChange = updateVertCols;
numPoints.onChange = updateNumVerts;
inPointSizes.onChange = updatePointSizes;

seed.onChange =
    arr.onChange =
    vertCols.onLinkChanged =
    inPointSizes.onLinkChanged = reset;

exe.onTriggered = doRender;

function doRender()
{
    let shader = cgl.getShader();
    op.checkGraphicsApi();

    if (CABLES.UI && shader)
    {
        if (shader.glPrimitive != cgl.gl.POINTS) op.setUiError("nopointmat", "Using a Material not made for point rendering. Try to use PointMaterial.");
        else op.setUiError("nopointmat", null);
    }

    if (needsRebuild || !mesh) rebuild();
    if (!deactivated && mesh) mesh.render(shader);
    outTrigger.trigger();
}

function reset()
{
    deactivated = arr.get() == null;

    if (!deactivated)needsRebuild = true;
    else needsRebuild = false;
}

function updateTexCoordsPorts()
{
    if (inCoords.isLinked())
    {
        seed.setUiAttribs({ "greyout": true });
        pTexCoordRand.setUiAttribs({ "greyout": true });
    }
    else
    {
        pTexCoordRand.setUiAttribs({ "greyout": false });

        if (!pTexCoordRand.get()) seed.setUiAttribs({ "greyout": true });
        else seed.setUiAttribs({ "greyout": false });
    }

    disposeMesh();
    needsRebuild = true;
}

function updatePointSizes()
{
    if (!inPointSizes.get()) return;

    if (!geom.getAttribute("attrPointSize")) reset();

    if (mesh)mesh.setAttribute("attrPointSize", inPointSizes.get(), 1);
}

function updateVertCols()
{
    needsRebuild = true;
}

function updateNumVerts()
{
    if (mesh)
    {
        mesh.setNumIndices(Math.min(geom.vertices.length / 3, numPoints.get()));
        if (numPoints.get() == 0)mesh.setNumIndices(geom.vertices.length / 3);
    }
}

function disposeMesh()
{
    if (mesh)mesh.dispose();
    mesh = null;
}

function rebuild()
{
    let verts = arr.get() || [];

    if (verts.length % 3 !== 0)
    {
        op.setUiError("div3", "Array length not multiple of 3");

        return;
    }
    else op.setUiError("div3", null);

    if (geom.vertices.length == verts.length && mesh && !inCoords.isLinked() && !vertCols.isLinked() && !geom.getAttribute("attrPointSize"))
    {
        mesh.setAttribute(CGL.SHADERVAR_VERTEX_POSITION, verts, 3);
        geom.vertices = verts;
        needsRebuild = false;

        return;
    }

    // if (geom.getAttribute("attrPointSize" && inPointSizes.isLinked())) changed = true;

    geom.clear();
    let num = verts.length / 3;
    num = Math.abs(Math.floor(num));

    if (num == 0) return;

    if (!texCoords || texCoords.length != num * 2) texCoords = new Float32Array(num * 2); // num*2;//=

    let rndTc = pTexCoordRand.get();

    if (!inCoords.isLinked())
    {
        Math.randomSeed = seed.get();
        texCoords = []; // needed otherwise its using the reference to input incoords port

        for (let i = 0; i < num; i++)
        {
            if (geom.vertices[i * 3] != verts[i * 3] ||
                geom.vertices[i * 3 + 1] != verts[i * 3 + 1] ||
                geom.vertices[i * 3 + 2] != verts[i * 3 + 2])
            {
                if (rndTc)
                {
                    texCoords[i * 2] = Math.seededRandom();
                    texCoords[i * 2 + 1] = Math.seededRandom();
                }
                else
                {
                    texCoords[i * 2] = i / num;
                    texCoords[i * 2 + 1] = i / num;
                }
            }
        }
    }

    if (vertCols.get())
    {
        if (vertCols.get().length != num * 4)
        {
            op.setUiError("vertColWrongLength", "Color array does not have the correct length! (should be " + num * 4 + ")");

            disposeMesh();
            return;
        }
        else op.setUiError("vertColWrongLength", null);

        geom.vertexColors = vertCols.get();
    }
    else
    {
        op.setUiError("vertColWrongLength", null);
        geom.vertexColors = [];
    }

    if (inPointSizes.get())
    {
        if (inPointSizes.get().length != num)
        {
            op.setUiError("pointsizeWrongLength", "Color array does not have the correct length! (should be " + num + ")");
            disposeMesh();
            return;
        }
        else op.setUiError("pointsizeWrongLength", null);

        geom.setAttribute("attrPointSize", inPointSizes.get(), 1);
    }
    else
    {
        op.setUiError("pointsizeWrongLength", null);
        geom.setAttribute("attrPointSize", [], 1);
    }

    if (inCoords.isLinked()) texCoords = inCoords.get();

    geom.setPointVertices(verts);
    geom.setTexCoords(texCoords);

    if (!mesh)mesh = new CGL.Mesh(cgl, geom, { "glPrimitive": cgl.gl.POINTS });

    mesh.addVertexNumbers = true;
    mesh.setGeom(geom);

    outGeom.setRef(geom);

    updateNumVerts();
    needsRebuild = false;
}

}
};






// **************************************************************
// 
// Ops.Graphics.Transform
// 
// **************************************************************

Ops.Graphics.Transform= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    render = op.inTrigger("render"),
    posX = op.inFloat("posX", 0),
    posY = op.inFloat("posY", 0),
    posZ = op.inFloat("posZ", 0),
    scale = op.inFloat("scale", 1),
    rotX = op.inFloat("rotX", 0),
    rotY = op.inFloat("rotY", 0),
    rotZ = op.inFloat("rotZ", 0),
    trigger = op.outTrigger("trigger");

op.setPortGroup("Rotation", [rotX, rotY, rotZ]);
op.setPortGroup("Translation", [posX, posY, posZ]);
op.setPortGroup("Scale", [scale]);
op.setUiAxisPorts(posX, posY, posZ);

op.toWorkPortsNeedToBeLinked(render, trigger);

const vPos = vec3.create();
const vScale = vec3.create();
const transMatrix = mat4.create();
mat4.identity(transMatrix);

let
    doScale = false,
    doTranslate = false,
    translationChanged = true,
    scaleChanged = true,
    rotChanged = true;

rotX.onChange = rotY.onChange = rotZ.onChange = setRotChanged;
posX.onChange = posY.onChange = posZ.onChange = setTranslateChanged;
scale.onChange = setScaleChanged;

render.onTriggered = function ()
{
    // if(!CGL.TextureEffect.checkOpNotInTextureEffect(op)) return;

    let updateMatrix = false;
    if (translationChanged)
    {
        updateTranslation();
        updateMatrix = true;
    }
    if (scaleChanged)
    {
        updateScale();
        updateMatrix = true;
    }
    if (rotChanged) updateMatrix = true;

    if (updateMatrix) doUpdateMatrix();

    const cg = op.patch.cg || op.patch.cgl;
    cg.pushModelMatrix();
    mat4.multiply(cg.mMatrix, cg.mMatrix, transMatrix);

    trigger.trigger();
    cg.popModelMatrix();

    if (CABLES.UI)
    {
        if (!posX.isLinked() && !posY.isLinked() && !posZ.isLinked())
        {
            gui.setTransform(op.id, posX.get(), posY.get(), posZ.get(), op.uiAttribs.comment);

            if (op.isCurrentUiOp())
                gui.setTransformGizmo(
                    {
                        "posX": posX,
                        "posY": posY,
                        "posZ": posZ
                    });
        }
    }
};

// op.transform3d = function ()
// {
//     return { "pos": [posX, posY, posZ] };
// };

function doUpdateMatrix()
{
    mat4.identity(transMatrix);
    if (doTranslate) mat4.translate(transMatrix, transMatrix, vPos);

    if (rotX.get() !== 0) mat4.rotateX(transMatrix, transMatrix, rotX.get() * CGL.DEG2RAD);
    if (rotY.get() !== 0) mat4.rotateY(transMatrix, transMatrix, rotY.get() * CGL.DEG2RAD);
    if (rotZ.get() !== 0) mat4.rotateZ(transMatrix, transMatrix, rotZ.get() * CGL.DEG2RAD);

    if (doScale) mat4.scale(transMatrix, transMatrix, vScale);
    rotChanged = false;
}

function updateTranslation()
{
    doTranslate = false;
    if (posX.get() !== 0.0 || posY.get() !== 0.0 || posZ.get() !== 0.0) doTranslate = true;
    vec3.set(vPos, posX.get(), posY.get(), posZ.get());
    translationChanged = false;
}

function updateScale()
{
    doScale = true;
    vec3.set(vScale, scale.get(), scale.get(), scale.get());
    scaleChanged = false;
}

function setTranslateChanged()
{
    translationChanged = true;
}

function setScaleChanged()
{
    scaleChanged = true;
}

function setRotChanged()
{
    rotChanged = true;
}

doUpdateMatrix();

}
};






// **************************************************************
// 
// Ops.Gl.Matrix.Scale
// 
// **************************************************************

Ops.Gl.Matrix.Scale= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    render = op.inTrigger("render"),
    scale = op.inFloat("scale", 1.0),
    scaleX = op.inFloat("x", 1),
    scaleY = op.inFloat("y", 1),
    scaleZ = op.inFloat("z", 1),
    trigger = op.outTrigger("trigger");

op.setPortGroup("Axis", [scaleX, scaleY, scaleZ]);

const vScale = vec3.create();

scaleX.onChange =
    scaleY.onChange =
    scaleZ.onChange =
    scale.onChange = scaleChanged;

scaleChanged();

render.onTriggered = function ()
{
    const cgl = op.patch.cg || op.patch.cgl;
    cgl.pushModelMatrix();
    mat4.scale(cgl.mMatrix, cgl.mMatrix, vScale);
    trigger.trigger();
    cgl.popModelMatrix();
};

function scaleChanged()
{
    const s = scale.get();
    vec3.set(vScale, s * scaleX.get(), s * scaleY.get(), s * scaleZ.get());
}

}
};






// **************************************************************
// 
// Ops.Gl.Meshes.TextMesh_v3
// 
// **************************************************************

Ops.Gl.Meshes.TextMesh_v3= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"textmesh_frag":"{{MODULES_HEAD}}\n\n#define INSTANCING\n\nUNI sampler2D tex;\n#ifdef DO_MULTEX\n    UNI sampler2D texMul;\n#endif\n#ifdef DO_MULTEX_MASK\n    UNI sampler2D texMulMask;\n#endif\nIN vec2 texCoord;\nIN vec2 texPos;\nUNI float r;\nUNI float g;\nUNI float b;\nUNI float a;\n\nflat IN float frag_instIndex;\n\nvoid main()\n{\n    {{MODULE_BEGIN_FRAG}}\n\n    vec4 col=texture(tex,texCoord);\n    col.a=col.r;\n    col.r*=r;\n    col.g*=g;\n    col.b*=b;\n    col*=a;\n\n    if(col.a==0.0)discard;\n\n    #ifdef DO_MULTEX\n        col*=texture(texMul,texPos);\n    #endif\n\n    #ifdef DO_MULTEX_MASK\n        col*=texture(texMulMask,texPos).r;\n    #endif\n\n    {{MODULE_COLOR}}\n\n    outColor=col;\n}","textmesh_vert":"{{MODULES_HEAD}}\n\nUNI sampler2D tex;\nUNI mat4 projMatrix;\nUNI mat4 modelMatrix;\nUNI mat4 viewMatrix;\nUNI float scale;\nIN vec3 vPosition;\nIN vec2 attrTexCoord;\nIN mat4 instMat;\nIN vec2 attrTexOffsets;\nIN vec2 attrTexSize;\nIN vec2 attrTexPos;\nIN float attrVertIndex;\nIN float instanceIndex;\nflat OUT float frag_instIndex;\n\nOUT vec2 texPos;\n\nOUT vec2 texCoord;\nOUT vec4 modelPos;\n\nvoid main()\n{\n\n    texCoord=(attrTexCoord*(attrTexSize)) + attrTexOffsets;\n    mat4 instMVMat=instMat;\n    instMVMat[3][0]*=scale;\n\n    texPos=attrTexPos;\n\n    vec4 pos=vec4( vPosition.x*(attrTexSize.x/attrTexSize.y)*scale,vPosition.y*scale,vPosition.z*scale, 1. );\n\n    mat4 mvMatrix=viewMatrix * modelMatrix * instMVMat;\n    frag_instIndex=instanceIndex;\n\n    {{MODULE_VERTEX_POSITION}}\n\n    gl_Position = projMatrix * mvMatrix * pos;\n}\n\n",};
const
    render = op.inTrigger("Render"),
    str = op.inString("Text", "cables"),
    scaleText = op.inFloat("Scale Text", 1),
    scale = op.inFloat("Scale", 1),
    inFont = op.inString("Font", "Arial"),
    align = op.inDropDown("align", ["left", "center", "right"], "center"),
    valign = op.inDropDown("vertical align", ["Top", "Middle", "Bottom"], "Middle"),
    lineHeight = op.inFloat("Line Height", 1),
    letterSpace = op.inFloat("Letter Spacing"),

    tfilter = op.inSwitch("filter", ["nearest", "linear", "mipmap"], "mipmap"),
    aniso = op.inSwitch("Anisotropic", [0, 1, 2, 4, 8, 16], 0),

    inMulTex = op.inTexture("Texture Color"),
    inMulTexMask = op.inTexture("Texture Mask"),
    next = op.outTrigger("Next"),
    textureOut = op.outTexture("texture"),
    outLines = op.outNumber("Total Lines", 0),
    outWidth = op.outNumber("Width", 0),
    loaded = op.outBoolNum("Font Available", 0);

const cgl = op.patch.cgl;
const vScale = vec3.create();
let maxWidth = 0;

vec3.set(vScale, 1, 1, 1);

op.toWorkPortsNeedToBeLinked(render);

op.setPortGroup("Masking", [inMulTex, inMulTexMask]);

scale.setUiAttribs({ "title": "Line Scale" });

textureOut.setUiAttribs({ "hidePort": true });

const textureSize = 1024;
let fontLoaded = false;
let needUpdate = true;

align.onChange =
    str.onChange =
    lineHeight.onChange = generateMeshLater;

function generateMeshLater()
{
    needUpdate = true;
}

let canvasid = null;
CABLES.OpTextureMeshCanvas = {};
let valignMode = 0;

const geom = null;
let mesh = null;

let createMesh = true;
let createTexture = true;

op.onDelete = function () { if (mesh) mesh.dispose(); };

scale.onChange = updateSize;

scaleText.onChange = () =>
{
    vec3.set(vScale, scaleText.get(), scaleText.get(), scaleText.get());
    updateSize();
};

aniso.onChange =
    tfilter.onChange = () =>
    {
        getFont().texture = null;
        createTexture = true;
    };

inMulTexMask.onChange =
    inMulTex.onChange = function ()
    {
        shader.toggleDefine("DO_MULTEX", inMulTex.get());
        shader.toggleDefine("DO_MULTEX_MASK", inMulTexMask.get());
    };

textureOut.setRef(null);
inFont.onChange = function ()
{
    createTexture = true;
    createMesh = true;
    checkFont();
};

op.patch.on("fontLoaded", (fontName) =>
{
    if (fontName == inFont.get())
    {
        createTexture = true;
        createMesh = true;
    }
});

function checkFont()
{
    const oldFontLoaded = fontLoaded;
    try
    {
        fontLoaded = document.fonts.check("20px \"" + inFont.get() + "\"");
    }
    catch (ex)
    {
        op.logError(ex);
    }

    if (!oldFontLoaded && fontLoaded)
    {
        loaded.set(true);
        createTexture = true;
        createMesh = true;
    }

    if (!fontLoaded) setTimeout(checkFont, 250);
}

valign.onChange = function ()
{
    if (valign.get() == "Middle") valignMode = 0;
    else if (valign.get() == "Top") valignMode = 1;
    else if (valign.get() == "Bottom") valignMode = 2;
};

function getFont()
{
    canvasid = "" + inFont.get();
    if (CABLES.OpTextureMeshCanvas.hasOwnProperty(canvasid))
        return CABLES.OpTextureMeshCanvas[canvasid];

    const fontImage = document.createElement("canvas");
    fontImage.dataset.font = inFont.get();
    fontImage.id = "texturetext_" + CABLES.generateUUID();
    fontImage.style.display = "none";
    const body = document.getElementsByTagName("body")[0];
    body.appendChild(fontImage);
    const _ctx = fontImage.getContext("2d");
    CABLES.OpTextureMeshCanvas[canvasid] = {
        "ctx": _ctx,
        "canvas": fontImage,
        "chars": {},
        "characters": "",
        "fontSize": 320
    };
    return CABLES.OpTextureMeshCanvas[canvasid];
}

op.onDelete = function ()
{
    if (canvasid && CABLES.OpTextureMeshCanvas[canvasid])
        CABLES.OpTextureMeshCanvas[canvasid].canvas.remove();
};

const shader = new CGL.Shader(cgl, "TextMesh", this);
shader.setSource(attachments.textmesh_vert, attachments.textmesh_frag);
const uniTex = new CGL.Uniform(shader, "t", "tex", 0);
const uniTexMul = new CGL.Uniform(shader, "t", "texMul", 1);
const uniTexMulMask = new CGL.Uniform(shader, "t", "texMulMask", 2);
const uniScale = new CGL.Uniform(shader, "f", "scale", scale);

const
    r = op.inFloatSlider("r", 1),
    g = op.inFloatSlider("g", 1),
    b = op.inFloatSlider("b", 1),
    a = op.inFloatSlider("a", 1),
    runiform = new CGL.Uniform(shader, "f", "r", r),
    guniform = new CGL.Uniform(shader, "f", "g", g),
    buniform = new CGL.Uniform(shader, "f", "b", b),
    auniform = new CGL.Uniform(shader, "f", "a", a);
r.setUiAttribs({ "colorPick": true });

op.setPortGroup("Display", [scale, inFont]);
op.setPortGroup("Alignment", [align, valign]);
op.setPortGroup("Color", [r, g, b, a]);

let height = 0;
const vec = vec3.create();
let lastTextureChange = -1;
let disabled = false;

render.onTriggered = function ()
{
    if (needUpdate)
    {
        generateMesh();
        needUpdate = false;
    }
    const font = getFont();
    if (font.lastChange != lastTextureChange)
    {
        createMesh = true;
        lastTextureChange = font.lastChange;
    }

    if (createTexture) generateTexture();
    if (createMesh) generateMesh();

    if (mesh && mesh.numInstances > 0)
    {
        cgl.pushBlendMode(CGL.BLEND_NORMAL, true);
        cgl.pushShader(shader);
        cgl.setTexture(0, textureOut.get().tex);

        const mulTex = inMulTex.get();
        if (mulTex) cgl.setTexture(1, mulTex.tex);

        const mulTexMask = inMulTexMask.get();
        if (mulTexMask) cgl.setTexture(2, mulTexMask.tex);

        if (valignMode === 2) vec3.set(vec, 0, height, 0);
        else if (valignMode === 1) vec3.set(vec, 0, 0, 0);
        else if (valignMode === 0) vec3.set(vec, 0, height / 2, 0);

        vec[1] -= lineHeight.get();
        cgl.pushModelMatrix();
        mat4.translate(cgl.mMatrix, cgl.mMatrix, vec);
        mat4.scale(cgl.mMatrix, cgl.mMatrix, vScale);

        if (!disabled) mesh.render(cgl.getShader());

        cgl.popModelMatrix();

        cgl.setTexture(0, null);
        cgl.popShader();
        cgl.popBlendMode();
    }

    next.trigger();
};

letterSpace.onChange = function ()
{
    createMesh = true;
};

function generateMesh()
{
    const theString = String(str.get() + "");
    if (!textureOut.get()) return;

    const font = getFont();
    if (!font.geom)
    {
        font.geom = new CGL.Geometry("textmesh");

        font.geom.vertices = [
            1.0, 1.0, 0.0,
            0.0, 1.0, 0.0,
            1.0, 0.0, 0.0,
            0.0, 0.0, 0.0
        ];

        font.geom.texCoords = new Float32Array([
            1.0, 1.0,
            0.0, 1.0,
            1.0, 0.0,
            0.0, 0.0
        ]);

        font.geom.verticesIndices = [
            0, 1, 2,
            2, 1, 3
        ];
    }

    if (!mesh) mesh = new CGL.Mesh(cgl, font.geom);

    const strings = (theString).split("\n");
    outLines.set(strings.length);

    const transformations = [];
    const tcOffsets = [];
    const tcSize = [];
    const texPos = [];
    const m = mat4.create();
    let charCounter = 0;
    maxWidth = 0;
    createTexture = false;

    for (let s = 0; s < strings.length; s++)
    {
        const txt = strings[s];
        const numChars = txt.length;

        let pos = 0;
        let offX = 0;
        let width = 0;

        for (let i = 0; i < numChars; i++)
        {
            const chStr = txt.substring(i, i + 1);
            const char = font.chars[String(chStr)];
            if (char)
            {
                width += (char.texCoordWidth / char.texCoordHeight);
                width += letterSpace.get();
            }
        }

        width -= letterSpace.get();
        maxWidth = Math.max(maxWidth, width);

        height = 0;

        if (align.get() == "left") offX = 0;
        else if (align.get() == "right") offX = width;
        else if (align.get() == "center") offX = width / 2;

        height = (s + 1) * lineHeight.get();

        for (let i = 0; i < numChars; i++)
        {
            const chStr = txt.substring(i, i + 1);
            const char = font.chars[String(chStr)];

            if (!char)
            {
                createTexture = true;
                return;
            }
            else
            {
                texPos.push(pos / width * 0.99 + 0.005, (1.0 - (s / (strings.length - 1))) * 0.99 + 0.005);
                tcOffsets.push(char.texCoordX, 1 - char.texCoordY - char.texCoordHeight);
                tcSize.push(char.texCoordWidth, char.texCoordHeight);

                mat4.identity(m);
                mat4.translate(m, m, [pos - offX, 0 - s * lineHeight.get(), 0]);

                pos += (char.texCoordWidth / char.texCoordHeight) + letterSpace.get();

                transformations.push(Array.prototype.slice.call(m));

                charCounter++;
            }
        }
    }

    const transMats = [].concat.apply([], transformations);

    disabled = false;
    if (transMats.length == 0) disabled = true;

    const n = transMats.length / 16;
    mesh.setNumInstances(n);

    if (mesh.numInstances == 0)
    {
        disabled = true;
        return;
    }
    updateSize();

    mesh.setAttribute("instMat", new Float32Array(transMats), 16, { "instanced": true });
    mesh.setAttribute("attrTexOffsets", new Float32Array(tcOffsets), 2, { "instanced": true });
    mesh.setAttribute("attrTexSize", new Float32Array(tcSize), 2, { "instanced": true });
    mesh.setAttribute("attrTexPos", new Float32Array(texPos), 2, { "instanced": true });

    createMesh = false;

    if (createTexture) generateTexture();
}

function updateSize()
{
    outWidth.set(maxWidth * scale.get() * scaleText.get());
}

function printChars(fontSize, simulate)
{
    const font = getFont();
    if (!simulate) font.chars = {};

    const ctx = font.ctx;

    ctx.font = fontSize + "px " + inFont.get();
    ctx.textAlign = "left";

    let posy = 0;
    let posx = 0;
    const lineHeight = fontSize * 1.4;
    const result = {
        "fits": true
    };

    for (let i = 0; i < font.characters.length; i++)
    {
        const chStr = String(font.characters.substring(i, i + 1));
        const chWidth = (ctx.measureText(chStr).width);

        if (posx + chWidth >= textureSize)
        {
            posy += lineHeight + 2;
            posx = 0;
        }

        if (!simulate)
        {
            font.chars[chStr] = {
                "str": chStr,
                "texCoordX": posx / textureSize,
                "texCoordY": posy / textureSize,
                "texCoordWidth": chWidth / textureSize,
                "texCoordHeight": lineHeight / textureSize
            };

            ctx.fillText(chStr, posx, posy + fontSize);
        }

        posx += chWidth + 12;
    }

    if (posy > textureSize - lineHeight)
    {
        result.fits = false;
    }

    result.spaceLeft = textureSize - posy;

    return result;
}

function generateTexture()
{
    let filter = CGL.Texture.FILTER_LINEAR;
    if (tfilter.get() == "nearest") filter = CGL.Texture.FILTER_NEAREST;
    if (tfilter.get() == "mipmap") filter = CGL.Texture.FILTER_MIPMAP;

    const font = getFont();
    let string = String(str.get());
    if (string == null || string == undefined) string = "";
    for (let i = 0; i < string.length; i++)
    {
        const ch = string.substring(i, i + 1);
        if (font.characters.indexOf(ch) == -1)
        {
            font.characters += ch;
            createTexture = true;
        }
    }

    const ctx = font.ctx;
    font.canvas.width = font.canvas.height = textureSize;

    if (!font.texture)
        font.texture = CGL.Texture.createFromImage(cgl, font.canvas,
            {
                "filter": filter,
                "anisotropic": parseFloat(aniso.get())
            });

    font.texture.setSize(textureSize, textureSize);

    ctx.fillStyle = "transparent";
    ctx.clearRect(0, 0, textureSize, textureSize);
    ctx.fillStyle = "rgba(255,255,255,255)";

    let fontSize = font.fontSize + 40;
    let simu = printChars(fontSize, true);

    while (!simu.fits)
    {
        fontSize -= 5;
        simu = printChars(fontSize, true);
    }

    printChars(fontSize, false);

    ctx.restore();

    font.texture.initTexture(font.canvas, filter);
    font.texture.unpackAlpha = true;
    textureOut.setRef(font.texture);

    font.lastChange = CABLES.now();

    createMesh = true;
    createTexture = false;
}

}
};






// **************************************************************
// 
// Ops.Gl.Meshes.RectangleRounded_v2
// 
// **************************************************************

Ops.Gl.Meshes.RectangleRounded_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    render = op.inTrigger("render"),
    inSegments = op.inInt("Segments", 24),
    trigger = op.outTrigger("trigger"),
    sizeW = op.inFloat("width", 1),
    sizeH = op.inFloat("height", 1),
    borderRadius = op.inFloatSlider("border radius", 0.5),
    geomOut = op.outObject("geometry"),
    inTopLeftCorner = op.inBool("Top Left", true),
    inTopRightCorner = op.inBool("Top Right", true),
    inBottomLeftCorner = op.inBool("Bottom Left", true),
    inBottomRightCorner = op.inBool("Bottom Right", true),
    inDraw = op.inBool("Draw", true);

const geom = new CGL.Geometry("triangle");

geomOut.ignoreValueSerialize = true;

op.toWorkPortsNeedToBeLinked(render);
op.setPortGroup("Size", [sizeW, sizeH, borderRadius, inSegments]);

const CORNER_PORTS = [inTopLeftCorner, inTopRightCorner, inBottomLeftCorner, inBottomRightCorner];
CORNER_PORTS.forEach((port) =>
{
    port.onChange = create;
});

op.setPortGroup("Round Corner", CORNER_PORTS);

op.onDelete = function () { if (mesh)mesh.dispose(); };

const cgl = op.patch.cgl;
let mesh = null;

sizeW.onChange =
    sizeH.onChange =
    borderRadius.onChange =
    inSegments.onChange = create;

inDraw.onChange = () => { op.setUiAttrib({ "extendTitle": inDraw.get() ? "" : "x" }); };

create();

render.onTriggered = function ()
{
    if (inDraw.get()) mesh.render(cgl.getShader());
    trigger.trigger();
};

function create()
{
    const w = Math.abs(sizeW.get());
    const h = Math.abs(sizeH.get());

    const r = w < h ? (borderRadius.get() * w) / 2 : (borderRadius.get() * h) / 2;

    const wi = w - 2 * r;
    const hi = h - 2 * r;
    const wiHalf = wi / 2;
    const hiHalf = hi / 2;

    const segments = Math.abs(inSegments.get() || 1);

    const topLeftCircleMiddle = [-1 * wiHalf, hiHalf, 0];
    const bottomLeftCircleMiddle = [-1 * wiHalf, -1 * hiHalf, 0];
    const topRightCircleMiddle = [wiHalf, hiHalf, 0];
    const bottomRightCircleMiddle = [wiHalf, -1 * hiHalf, 0];

    const circleVerts = [];
    let lastX = 0;
    let lastY = 0;

    // top left circle
    if (inTopLeftCorner.get())
    {
        for (let i = 0; i <= segments; i += 1)
        {
            const x = topLeftCircleMiddle[0] + (0 - r * Math.cos((i * Math.PI) / 2 / segments));
            const y = topLeftCircleMiddle[1] + r * Math.sin((i * Math.PI) / 2 / segments);

            circleVerts.push(x, y, 0);

            if (i > 1)
            {
                circleVerts.push(lastX, lastY, 0);
            }

            if (i <= segments - 1) circleVerts.push(...topLeftCircleMiddle);

            lastX = x;
            lastY = y;
        }
    }
    else
    {
        circleVerts.push(...topLeftCircleMiddle);
        circleVerts.push(-wiHalf, hiHalf + r, 0);
        circleVerts.push(-wiHalf - r, hiHalf + r, 0);

        circleVerts.push(...topLeftCircleMiddle);
        circleVerts.push(-wiHalf - r, hiHalf + r, 0);
        circleVerts.push(-wiHalf - r, hiHalf, 0);
    }

    if (inTopRightCorner.get())
    {
    // top right circle
        for (let i = 0; i <= segments; i += 1)
        {
            const x = topRightCircleMiddle[0] + r * Math.cos((i * Math.PI) / 2 / segments);
            const y = topRightCircleMiddle[1] + r * Math.sin((i * Math.PI) / 2 / segments);

            if (i > 1)
            {
                circleVerts.push(...topRightCircleMiddle, lastX, lastY, 0);
            }

            circleVerts.push(x, y, 0);

            if (i === segments - 1) circleVerts.push(...topRightCircleMiddle);

            lastX = x;
            lastY = y;
        }
    }
    else
    {
        circleVerts.push(...topRightCircleMiddle);
        circleVerts.push(wiHalf + r, hiHalf, 0);
        circleVerts.push(wiHalf + r, hiHalf + r, 0);

        circleVerts.push(...topRightCircleMiddle);
        circleVerts.push(wiHalf + r, hiHalf + r, 0);
        circleVerts.push(wiHalf, hiHalf + r, 0);
    }

    if (inBottomRightCorner.get())
    {
    // bottom right circle
        for (let i = 0; i <= segments; i += 1)
        {
            const x = bottomRightCircleMiddle[0] + r * Math.cos((i * Math.PI) / 2 / segments);
            const y = bottomRightCircleMiddle[1] + r * -1 * Math.sin((i * Math.PI) / 2 / segments);

            circleVerts.push(x, y, 0);

            if (i > 1)
            {
                circleVerts.push(lastX, lastY, 0);
            }

            if (i <= segments - 1) circleVerts.push(...bottomRightCircleMiddle);

            lastX = x;
            lastY = y;
        }
    }
    else
    {
        circleVerts.push(...bottomRightCircleMiddle);
        circleVerts.push(wiHalf + r, -hiHalf - r, 0);
        circleVerts.push(wiHalf + r, -hiHalf, 0);

        circleVerts.push(...bottomRightCircleMiddle);
        circleVerts.push(wiHalf, -hiHalf - r, 0);
        circleVerts.push(wiHalf + r, -hiHalf - r, 0);
    }

    if (inBottomLeftCorner.get())
    {
        // bottom left circle
        // for (let i =0; i <= segments; i += 1)
        lastX = bottomLeftCircleMiddle[0] + r * -1 * Math.cos((segments * Math.PI) / 2 / segments);
        lastY = bottomLeftCircleMiddle[1] + r * -1 * Math.sin((segments * Math.PI) / 2 / segments);

        for (let i = segments; i >= 0; i -= 1)
        {
            const x = bottomLeftCircleMiddle[0] + r * -1 * Math.cos((i * Math.PI) / 2 / segments);
            const y = bottomLeftCircleMiddle[1] + r * -1 * Math.sin((i * Math.PI) / 2 / segments);

            circleVerts.push(x, y, 0);
            // if (i < segments)
            circleVerts.push(lastX, lastY, 0);

            circleVerts.push(...bottomLeftCircleMiddle);

            lastX = x;
            lastY = y;
        }
    }
    else
    {
        circleVerts.push(...bottomLeftCircleMiddle);
        circleVerts.push(-wiHalf - r, -hiHalf - r, 0);
        circleVerts.push(-wiHalf, -hiHalf - r, 0);

        circleVerts.push(...bottomLeftCircleMiddle);
        circleVerts.push(-wiHalf - r, -hiHalf, 0);
        circleVerts.push(-wiHalf - r, -hiHalf - r, 0);
    }

    geom.vertices = [
        // inner rectangle

        -1 * wiHalf, -hiHalf, 0,
        wiHalf, hiHalf, 0,
        -1 * wiHalf, hiHalf, 0,

        -1 * wiHalf, -1 * hiHalf, 0,
        wiHalf, -1 * hiHalf, 0,
        wiHalf, hiHalf, 0,

        // left rectangle

        -1 * wiHalf - r, -1 * hiHalf, 0,
        -1 * wiHalf, -1 * hiHalf, 0,
        -1 * wiHalf - r, hiHalf, 0,

        -1 * wiHalf - r, hiHalf, 0,
        -1 * wiHalf, -1 * hiHalf, 0,
        -1 * wiHalf, hiHalf, 0,

        // top rectangle

        -1 * wiHalf, hiHalf, 0,
        wiHalf, hiHalf + r, 0,
        -1 * wiHalf, hiHalf + r, 0,

        wiHalf, hiHalf + r, 0,
        -1 * wiHalf, hiHalf, 0,
        wiHalf, hiHalf, 0,

        // bottom rectangle
        -1 * wiHalf, -1 * hiHalf, 0,
        -1 * wiHalf, -1 * hiHalf - r, 0,
        wiHalf, -1 * hiHalf - r, 0,

        wiHalf, -1 * hiHalf, 0,
        -1 * wiHalf, -1 * hiHalf, 0,
        wiHalf, -1 * hiHalf - r, 0,

        // right rectangle

        wiHalf + r, hiHalf, 0,
        wiHalf, hiHalf, 0,
        wiHalf + r, -1 * hiHalf, 0,

        wiHalf + r, -1 * hiHalf, 0,
        wiHalf, hiHalf, 0,
        wiHalf, -1 * hiHalf, 0,
        ...circleVerts
    ];

    geom.texCoords = [];
    const wAbs = Math.abs(w);
    const hAbs = Math.abs(h);

    for (let i = 0; i < geom.vertices.length; i += 3)
    {
        geom.texCoords[(i / 3) * 2 + 0] = Math.abs(geom.vertices[i + 0] / -wAbs - 0.5);
        geom.texCoords[(i / 3) * 2 + 1] = Math.abs(geom.vertices[i + 1] / hAbs - 0.5);
    }

    geom.vertexNormals = geom.vertices.map((vert, i) => { return (i % 3 === 2 ? 1.0 : 0.0); });
    geom.tangents = geom.vertices.map((vert, i) => { return (i % 3 === 0 ? -1.0 : 0.0); });
    geom.biTangents = geom.vertices.map((vert, i) => { return (i % 3 === 1 ? -1.0 : 0.0); });

    if (geom.vertices.length == 0) return;
    if (mesh) mesh.dispose();

    if (mesh)mesh.dispose();
    mesh = (op.patch.cg || op.patch.cgl).createMesh(geom, { "opId": op.id });
    geomOut.setRef(geom);
}

}
};






// **************************************************************
// 
// Ops.Math.MathExpression
// 
// **************************************************************

Ops.Math.MathExpression= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const inA = op.inFloat("A", 0);
const inB = op.inFloat("B", 1);
const inC = op.inFloat("C", 2);
const inD = op.inFloat("D", 3);
op.setPortGroup("Parameters", [inA, inB, inC, inD]);
const inExpression = op.inString("Expression", "a*(b+c+d)");
op.setPortGroup("Expression", [inExpression]);
const outResult = op.outNumber("Result");
const outExpressionIsValid = op.outBool("Expression Valid");

let currentFunction = inExpression.get();
let functionValid = false;

const createFunction = () =>
{
    try
    {
        currentFunction = new Function("m", "a", "b", "c", "d", `with(m) { return ${inExpression.get()} }`);
        functionValid = true;
        evaluateFunction();
        outExpressionIsValid.set(functionValid);
    }
    catch (e)
    {
        functionValid = false;
        outExpressionIsValid.set(functionValid);
        if (e instanceof ReferenceError || e instanceof SyntaxError) return;
    }
};

const evaluateFunction = () =>
{
    if (functionValid)
    {
        outResult.set(currentFunction(Math, inA.get(), inB.get(), inC.get(), inD.get()));
        if (!inExpression.get()) outResult.set(0);
    }

    outExpressionIsValid.set(functionValid);
};


inA.onChange = inB.onChange = inC.onChange = inD.onChange = evaluateFunction;
inExpression.onChange = createFunction;
createFunction();

}
};






// **************************************************************
// 
// Ops.Array.ArrayGetString_v2
// 
// **************************************************************

Ops.Array.ArrayGetString_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    array = op.inArray("Array"),
    index = op.inInt("Index"),
    result = op.outString("Result"),
    found = op.outBoolNum("Found");

array.ignoreValueSerialize = true;
op.toWorkPortsNeedToBeLinked(array);

array.onChange =
index.onChange = update;

function update()
{
    const arr = array.get();
    if (arr)
    {
        const value = arr[index.get()];
        const isNull = value === undefined || value === null;
        if (isNull)
        {
            result.set("");
            found.set(false);
        }
        else
        {
            result.set(value);
            found.set(true);
        }
    }
    else
    {
        result.set("");
        found.set(false);
    }
}

}
};






// **************************************************************
// 
// Ops.Graphics.Meshes.Circle_v4
// 
// **************************************************************

Ops.Graphics.Meshes.Circle_v4= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    render = op.inTrigger("render"),
    radius = op.inFloat("radius", 0.5),
    innerRadius = op.inFloatSlider("innerRadius", 0),
    segments = op.inInt("segments", 40),
    percent = op.inFloatSlider("percent", 1),
    steps = op.inFloat("steps", 0),
    invertSteps = op.inBool("invertSteps", false),
    mapping = op.inSwitch("mapping", ["flat", "round"]),
    drawSpline = op.inBool("Spline", false),
    doRender = op.inBool("Draw", true),
    trigger = op.outTrigger("trigger"),
    geomOut = op.outObject("geometry", null, "geometry");

op.setPortGroup("Size", [radius, innerRadius]);
op.setPortGroup("Display", [percent, steps, invertSteps]);
op.toWorkShouldNotBeChild("Ops.Gl.TextureEffects.ImageCompose", CABLES.Port.TYPE_FUNCTION);

doRender.setUiAttribs({ "title": "Render mesh" });

mapping.set("flat");

mapping.onChange =
    segments.onChange =
    radius.onChange =
    innerRadius.onChange =
    percent.onChange =
    steps.onChange =
    invertSteps.onChange =
    drawSpline.onChange = calcLater;

geomOut.ignoreValueSerialize = true;
const cgl = op.patch.cgl;

let geom = new CGL.Geometry("circle");
let mesh = null;
const lastSegs = -1;

let oldPrim = 0;
let shader = null;
let needsCalc = true;

render.onTriggered = renderMesh;
op.onDelete = function () { if (mesh) mesh.dispose(); };

doRender.onChange = () => { op.setUiAttrib({ "extendTitle": doRender.get() ? "" : "x" }); };

op.preRender = () =>
{
    renderMesh();
};

render.onLinkChanged = function ()
{
    if (!render.isLinked()) geomOut.set(null);
    else geomOut.setRef(geom);
};

function renderMesh()
{
    if (!op.patch.cg) return;
    if (needsCalc) calc();

    if (!CGL.TextureEffect.checkOpNotInTextureEffect(op)) return;

    shader = op.patch.cg.getShader();
    if (!shader) return;
    oldPrim = shader.glPrimitive;

    if (drawSpline.get()) shader.glPrimitive = cgl.gl.LINE_STRIP;

    if (doRender.get() && mesh)
    {
        mesh.render(shader);
    }
    trigger.trigger();

    shader.glPrimitive = oldPrim;
}

function calc()
{
    const segs = Math.max(3, Math.floor(segments.get()));

    geom.clear();

    const faces = [];
    const texCoords = [];
    const vertexNormals = [];
    const tangents = [];
    const biTangents = [];

    let i = 0,
        degInRad = 0;
    let oldPosX = 0,
        oldPosY = 0;
    let oldPosXTexCoord = 0,
        oldPosYTexCoord = 0;

    let oldPosXIn = 0,
        oldPosYIn = 0;
    let oldPosXTexCoordIn = 0,
        oldPosYTexCoordIn = 0;

    let posxTexCoordIn = 0,
        posyTexCoordIn = 0;
    let posxTexCoord = 0,
        posyTexCoord = 0;
    let posx = 0,
        posy = 0;

    const perc = Math.max(0.0, percent.get());
    const verts = [];

    if (drawSpline.get())
    {
        let lastX = 0;
        let lastY = 0;
        const tc = [];
        for (i = 0; i <= segs * perc; i++)
        {
            degInRad = (360 / segs) * i * CGL.DEG2RAD;
            posx = Math.cos(degInRad) * radius.get();
            posy = Math.sin(degInRad) * radius.get();

            posyTexCoord = 0.5;

            if (i > 0)
            {
                verts.push(lastX);
                verts.push(lastY);
                verts.push(0);
                posxTexCoord = 1.0 - (i - 1) / segs;

                tc.push(posxTexCoord, posyTexCoord);
            }
            verts.push(posx);
            verts.push(posy);
            verts.push(0);

            lastX = posx;
            lastY = posy;
        }
        geom.setPointVertices(verts);
    }
    else
    if (innerRadius.get() <= 0)
    {
        for (i = 0; i <= segs * perc; i++)
        {
            degInRad = (360 / segs) * i * CGL.DEG2RAD;
            posx = Math.cos(degInRad) * radius.get();
            posy = Math.sin(degInRad) * radius.get();

            if (mapping.get() == "flat")
            {
                posxTexCoord = (Math.cos(degInRad) + 1.0) / 2;
                posyTexCoord = 1.0 - (Math.sin(degInRad) + 1.0) / 2;
                posxTexCoordIn = 0.5;
                posyTexCoordIn = 0.5;
            }
            else if (mapping.get() == "round")
            {
                posxTexCoordIn = i / segs;
                posyTexCoordIn = 1;

                posxTexCoord = 1.0 - (i + 1) / segs;
                posyTexCoord = 0;
            }

            faces.push(
                [0, 0, 0],
                [oldPosX, oldPosY, 0],
                [posx, posy, 0]
            );

            texCoords.push(
                posxTexCoordIn, posyTexCoordIn, oldPosXTexCoord, oldPosYTexCoord, posxTexCoord, posyTexCoord
            );
            vertexNormals.push(0, 0, 1, 0, 0, 1, 0, 0, 1);
            tangents.push(1, 0, 0, 1, 0, 0, 1, 0, 0);
            biTangents.push(0, -1, 0, 0, -1, 0, 0, -1, 0);

            oldPosXTexCoord = posxTexCoord;
            oldPosYTexCoord = posyTexCoord;

            oldPosX = posx;
            oldPosY = posy;
        }

        geom = CGL.Geometry.buildFromFaces(faces, "circle");
        geom.vertexNormals = vertexNormals;
        geom.tangents = tangents;
        geom.biTangents = biTangents;
        geom.texCoords = texCoords;
    }
    else
    {
        let count = 0;
        const numSteps = segs * perc;
        const pos = 0;

        for (i = 0; i <= numSteps; i++)
        {
            count++;

            degInRad = (360 / segs) * i * CGL.DEG2RAD;
            posx = Math.cos(degInRad) * radius.get();
            posy = Math.sin(degInRad) * radius.get();

            const posxIn = Math.cos(degInRad) * innerRadius.get() * radius.get();
            const posyIn = Math.sin(degInRad) * innerRadius.get() * radius.get();

            if (mapping.get() == "round")
            {
                posxTexCoord = 1.0 - i / segs;
                posyTexCoord = 0;
                posxTexCoordIn = posxTexCoord;
                posyTexCoordIn = 1;
            }

            if (i > 0)
                if (steps.get() === 0.0 ||
                    (count % parseInt(steps.get(), 10) === 0 && !invertSteps.get()) ||
                    (count % parseInt(steps.get(), 10) !== 0 && invertSteps.get()))
                {
                    faces.push(
                        [posxIn, posyIn, 0],
                        [oldPosX, oldPosY, 0],
                        [posx, posy, 0]
                    );

                    faces.push(
                        [oldPosXIn, oldPosYIn, 0],
                        [oldPosX, oldPosY, 0],
                        [posxIn, posyIn, 0]
                    );

                    if (mapping.get() == "round")
                    {
                        const t = 1.0 - (i) / segs;
                        const t2 = 1.0 - (i + 1) / segs;
                        texCoords.push(
                            t2, 1, t, 0, t2, 0, t, 1, t, 0, t2, 1);

                        //                    texCoords.push(
                        //                        posxTexCoordIn, 1, oldPosXTexCoord, 0, t, 0,
                        //                        oldPosXTexCoord, 1, oldPosXTexCoordIn, 0, posxTexCoord, 1);
                    }
                    else
                    {
                        texCoords.push(
                            posxTexCoord, 0, oldPosXTexCoord, 0, posxTexCoordIn, 1, posxTexCoord, 1, oldPosXTexCoord, 0, oldPosXTexCoordIn, 1);
                    }

                    vertexNormals.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1);
                    tangents.push(1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0);
                    biTangents.push(0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1);
                }

            oldPosXTexCoordIn = posxTexCoordIn;
            oldPosYTexCoordIn = posyTexCoordIn;

            oldPosXTexCoord = posxTexCoord;
            oldPosYTexCoord = posyTexCoord;

            oldPosX = posx;
            oldPosY = posy;

            oldPosXIn = posxIn;
            oldPosYIn = posyIn;
        }

        geom = CGL.Geometry.buildFromFaces(faces, "circle");
        geom.vertexNormals = vertexNormals;
        geom.tangents = tangents;
        geom.biTangents = biTangents;

        if (mapping.get() == "flat") geom.mapTexCoords2d();
        else geom.texCoords = texCoords;
    }

    geomOut.setRef(geom);

    if (geom.vertices.length == 0) return;
    if (mesh) mesh.dispose();
    mesh = null;
    if (op.patch.cg)
        mesh = op.patch.cg.createMesh(geom, { "opId": op.id });
    needsCalc = false;
}

function calcLater()
{
    needsCalc = true;
}

}
};






// **************************************************************
// 
// Ops.String.SwitchString
// 
// **************************************************************

Ops.String.SwitchString= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    idx = op.inInt("Index"),
    result = op.outString("Result");

const valuePorts = [];

idx.onChange = update;

for (let i = 0; i < 10; i++)
{
    let p = op.inString("String " + i);
    valuePorts.push(p);
    p.onChange = update;
}

function update()
{
    if (idx.get() >= 0 && valuePorts[idx.get()])
    {
        result.set(valuePorts[idx.get()].get());
    }
}

/* minimalcore:start */
function updateUi()
{
  if(!CABLES.UI)return;
  for (let i = 0; i < valuePorts.length; i++) valuePorts[i].setUiAttribs({arrow:i==idx.get()})
}
idx.on("change",updateUi);
updateUi();
/* minimalcore:end */


}
};






// **************************************************************
// 
// Ops.Gl.Meshes.SplineMeshMaterial_v2
// 
// **************************************************************

Ops.Gl.Meshes.SplineMeshMaterial_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const attachments=op.attachments={"splinemat_frag":"IN vec2 texCoord;\nIN float splineDoDrawFrag;\nUNI vec4 color;\nUNI sampler2D tex;\nUNI sampler2D texMask;\n\n{{MODULES_HEAD}}\n\nvoid main()\n{\n    vec4 col=color;\n\n    #ifdef USE_TEXTURE\n        #ifdef TEX_COLORIZE\n            col*=texture(tex,texCoord);\n        #endif\n        #ifndef TEX_COLORIZE\n            col=texture(tex,texCoord);\n        #endif\n    #endif\n\n    col.a=color.a;\n\n    #ifdef USE_TEXMASK\n        col.a*=texture(texMask,texCoord).r;\n        if(col.a==0.0) discard;\n    #endif\n\n    {{MODULE_COLOR}}\n\n    // if(splineDoDrawFrag==0.0) col.rgb=vec3(1.0,0.0,0.0);\n    if(splineDoDrawFrag==0.0) discard;\n\n    outColor = col;\n}","splinemat_vert":"{{MODULES_HEAD}}\n\nIN vec3 vPosition;\nIN float attrVertIndex;\nIN float splineProgress;\nIN vec3 spline,spline2,spline3;\nIN float splineDoDraw;\n\nOUT float splineDoDrawFrag;\nOUT vec2 texCoord;\nOUT vec3 norm;\nUNI mat4 projMatrix;\nUNI mat4 viewMatrix;\nUNI mat4 modelMatrix;\n\nUNI float width;\nUNI float texOffset;\nUNI float aspect;\n\n#define PI 3.1415926538\n\nvec2 rotate(vec2 v, float a)\n{\n\tfloat s = sin(a);\n\tfloat c = cos(a);\n\tmat2 m = mat2(c, -s, s, c);\n\treturn m * v;\n}\n\nvec2 fix( vec4 i )\n{\n    vec2 res = i.xy / i.w;\n    return res;\n}\n\nvoid main()\n{\n    texCoord=vPosition.xy;\n    texCoord.y=texCoord.y*0.5+0.5;\n    #ifdef TEX_MAP_FULL\n        texCoord.x=splineProgress;\n    #endif\n    texCoord.x+=texOffset;\n\n    mat4 mMatrix=modelMatrix;\n    mat4 mvMatrix=viewMatrix * mMatrix;\n\n    splineDoDrawFrag=splineDoDraw;\n\n    // vec4 pos=vec4((spline2+spline3+spline)/3.0*vPosition,1.0);\n    vec4 pos=vec4(spline2,1.0);\n\n    {{MODULE_VERTEX_POSITION}}\n\n    vec4 finalPosition  = projMatrix * mvMatrix * (vec4(spline2,1.0));\n    vec4 finalPosition2 = projMatrix * mvMatrix * (vec4(spline3,1.0));\n\n    vec2 screenPos =fix(projMatrix * mvMatrix * vec4(spline,1.0));\n    vec2 screenPos2=fix(projMatrix * mvMatrix * vec4(spline2,1.0));\n    vec2 screenPos3=fix(projMatrix * mvMatrix * vec4(spline3,1.0));\n\n    float wid=width/10.0;\n\n    #ifndef PERSPWIDTH\n        wid=width*finalPosition.w*0.0025;\n    #endif\n\n    vec2 dir1 = normalize( screenPos2 - screenPos );\n    vec2 dir2 = normalize( screenPos3 - screenPos2 );\n\n\tif( screenPos2 == screenPos ) dir1 = normalize( screenPos3 - screenPos2 );\n\n    vec2 normal = vec2( -dir1.y/aspect, dir1.x ) * 0.5 * wid;\n    vec2 normal2 = vec2( -dir2.y/aspect, dir2.x ) * 0.5 * wid;\n\n    vec4 offset = vec4( mix(normal,normal2,vPosition.x) * vPosition.y, 0.0, 1.0 );\n\n    finalPosition = mix(finalPosition,finalPosition2,vPosition.x);\n\tfinalPosition.xy += offset.xy;\n\n    gl_Position = finalPosition;\n}\n",};
const
    render = op.inTrigger("Render"),
    inWidth = op.inFloat("Width", 0.2),
    inPerspective = op.inBool("Width Perspective", true),
    inTexture = op.inTexture("Texture"),
    inTextureMask = op.inTexture("Texture Mask"),
    inTexMap = op.inSwitch("Mapping", ["Full", "Face"], "Full"),
    inTexColorize = op.inBool("Colorize Texture", false),
    inTexOffset = op.inFloat("Offset", 0),
    r = op.inFloatSlider("r", Math.random()),
    g = op.inFloatSlider("g", Math.random()),
    b = op.inFloatSlider("b", Math.random()),
    a = op.inFloatSlider("a", 1),
    trigger = op.outTrigger("Trigger"),
    shaderOut = op.outObject("Shader");

r.setUiAttribs({ "colorPick": true });
shaderOut.ignoreValueSerialize = true;

const cgl = op.patch.cgl;

op.toWorkPortsNeedToBeLinked(render);
op.setPortGroup("Color", [r, g, b, a]);
op.setPortGroup("Texture", [inTexture, inTexMap, inTexColorize]);

const shader = new CGL.Shader(cgl, "splinemesh_material", this);
shader.setModules(["MODULE_VERTEX_POSITION", "MODULE_COLOR", "MODULE_BEGIN_FRAG"]);
shader.setSource(attachments.splinemat_vert, attachments.splinemat_frag);
shaderOut.setRef(shader);

const uniTex = shader.addUniformFrag("t", "tex");
const uniTexMask = shader.addUniformFrag("t", "texMask");

let aspect = 1.7777;

shader.addUniformFrag("4f", "color", r, g, b, a);
shader.addUniformFrag("f", "width", inWidth);
shader.addUniformFrag("f", "texOffset", inTexOffset);
shader.addUniformFrag("f", "aspect", aspect);
shader.toggleDefine("PERSPWIDTH", inPerspective);
shader.toggleDefine("USE_TEXTURE", inTexture);
shader.toggleDefine("TEX_COLORIZE", inTexColorize);
shader.toggleDefine("USE_TEXMASK", inTextureMask);

inTexMap.on("change", updateMapping);

render.onTriggered = doRender;
updateMapping();

function doRender()
{
    if (!shader) return;

    const vp = op.patch.cgl.getViewPort();
    const newAspect = vp[2] / vp[3];
    if (newAspect != aspect)
    {
        aspect = newAspect;
        shader.addUniformFrag("f", "aspect", aspect);
    }

    cgl.pushShader(shader);
    shader.popTextures();

    if (uniTex && inTexture.get()) shader.pushTexture(uniTex, inTexture.get().tex);
    if (uniTexMask && inTextureMask.get()) shader.pushTexture(uniTexMask, inTextureMask.get().tex);

    trigger.trigger();

    cgl.popShader();
}

function updateMapping()
{
    shader.toggleDefine("TEX_MAP_FULL", inTexMap.get() === "Full");
}

}
};






// **************************************************************
// 
// Ops.Gl.Meshes.SplineMesh_v2
// 
// **************************************************************

Ops.Gl.Meshes.SplineMesh_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    render = op.inTrigger("Render"),
    inPoints = op.inArray("Points"),
    inHardEdges = op.inBool("Tesselate Edges", false),
    inRenderMesh = op.inBool("Render Mesh", true),
    next = op.outTrigger("Next");

const geom = new CGL.Geometry("splinemesh_2");
geom.vertices = [];
geom.clear();

let thePoints = [];
const cgl = op.patch.cgl;
let points = new Float32Array();
let points2 = new Float32Array();
let points3 = new Float32Array();
let doDraw = new Float32Array();
let splineIndex = null;

let pointsProgress = new Float32Array();
const pointsDoDraw = new Float32Array();
const arrEdges = [];

const verts = [0, 0, 0];

let mesh = new CGL.Mesh(cgl, geom);
mesh.addVertexNumbers = true;

let rebuildLater = true;

inHardEdges.onChange =
    inPoints.onChange = () => { rebuildLater = true; };

render.onTriggered = renderMesh;

let shader = null;

function renderMesh()
{
    if (rebuildLater)rebuild();
    if (mesh && inRenderMesh.get())
    {
        if (shader != cgl.getShader())
        {
            shader = cgl.getShader();
            if (!shader) return;
            if (shader.getName() != "splinemesh_material") op.setUiError("nosplinemat", "Splinemesh needs a SplineMeshMaterial!");
            else op.setUiError("nosplinemat");

            shader = cgl.getShader();
        }

        if (verts.length > 0) mesh.render(shader);
    }

    next.trigger();
}

function buildMesh()
{
    verts.length = 0;

    const max = 1;
    const min = -max;

    for (let i = 0; i < thePoints.length / 3; i++)
    {
        verts.push(
            max, min, 0, 0, min, 0, max, max, 0, 0, min, 0, 0, max, 0, max, max, 0
        );
    }
    geom.vertices = verts;

    // if(mesh)mesh.dispose();
    if (!mesh) mesh = new CGL.Mesh(cgl, geom);

    mesh.addVertexNumbers = true;
    mesh.setGeom(geom);
    mesh.addVertexNumbers = true;
}

function rebuild()
{
    const inpoints = inPoints.get();

    if (!inpoints || inpoints.length === 0)
    {
        mesh = null;
        return;
    }

    if (inpoints[0] && inpoints[0].length)
    {
        const arr = [];
        splineIndex = [];
        let count = 0;

        for (let i = 0; i < inpoints.length; i++)
        {
            for (let j = 0; j < inpoints[i].length / 3; j++)
            {
                splineIndex[(count - 3) / 3] = i;// (i) / inpoints.length;

                arr[count++] = inpoints[i][j * 3 + 0];
                arr[count++] = inpoints[i][j * 3 + 1];
                arr[count++] = inpoints[i][j * 3 + 2];
            }
        }
        thePoints = arr;
    }
    else
    {
        splineIndex = null;
        thePoints = inpoints;
    }

    if (inHardEdges.get()) thePoints = tessEdges(thePoints);

    buildMesh();

    const newLength = thePoints.length * 6;
    let count = 0;
    let lastIndex = 0;
    let drawable = 0;

    if (points.length != newLength)
    {
        points = new Float32Array(newLength);
        points2 = new Float32Array(newLength);
        points3 = new Float32Array(newLength);

        doDraw = new Float32Array(newLength / 3);
        pointsProgress = new Float32Array(newLength / 3);

        for (let i = 0; i < newLength / 3; i++) pointsProgress[i] = i / (newLength / 3);
    }

    for (let i = 0; i < thePoints.length / 3; i++)
    {
        if (splineIndex)
        {
            if (i > 1 && lastIndex != splineIndex[i]) drawable = 0.0;
            else drawable = 1.0;
            lastIndex = splineIndex[i];
        }
        else drawable = 1.0;

        for (let j = 0; j < 6; j++)
        {
            doDraw[count / 3] = drawable;

            for (let k = 0; k < 3; k++)
            {
                points[count] = thePoints[(Math.max(0, i - 1)) * 3 + k];
                points2[count] = thePoints[(i + 0) * 3 + k];
                points3[count] = thePoints[(i + 1) * 3 + k];
                count++;
            }
        }
    }

    mesh.setAttribute("spline", points, 3);
    mesh.setAttribute("spline2", points2, 3);
    mesh.setAttribute("spline3", points3, 3);
    mesh.setAttribute("splineDoDraw", doDraw, 1);
    mesh.setAttribute("splineProgress", pointsProgress, 1);

    rebuildLater = false;
}

function ip(a, b, p)
{
    return a + p * (b - a);
}

function tessEdges(oldArr)
{
    let count = 0;
    const step = 0.001;
    const oneMinusStep = 1 - step;
    const l = oldArr.length * 3 - 3;
    arrEdges.length = l;

    const tessSplineIndex = [];

    if (splineIndex) tessSplineIndex[0] = splineIndex[1];

    for (let i = 0; i < oldArr.length - 3; i += 3)
    {
        arrEdges[count++] = oldArr[i + 0];
        arrEdges[count++] = oldArr[i + 1];
        arrEdges[count++] = oldArr[i + 2];
        if (splineIndex) tessSplineIndex[count / 3] = splineIndex[i / 3];

        arrEdges[count++] = ip(oldArr[i + 0], oldArr[i + 3], step);
        arrEdges[count++] = ip(oldArr[i + 1], oldArr[i + 4], step);
        arrEdges[count++] = ip(oldArr[i + 2], oldArr[i + 5], step);
        if (splineIndex) tessSplineIndex[count / 3] = splineIndex[i / 3];

        arrEdges[count++] = ip(oldArr[i + 0], oldArr[i + 3], oneMinusStep);
        arrEdges[count++] = ip(oldArr[i + 1], oldArr[i + 4], oneMinusStep);
        arrEdges[count++] = ip(oldArr[i + 2], oldArr[i + 5], oneMinusStep);
        if (splineIndex) tessSplineIndex[count / 3] = splineIndex[i / 3];
    }

    if (splineIndex) splineIndex = tessSplineIndex;

    return arrEdges;
}

}
};






// **************************************************************
// 
// Ops.Local.Vision.HandTracker
// 
// **************************************************************

Ops.Local.Vision.HandTracker= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
// Runs Google's current MediaPipe hand model (Tasks HandLandmarker, the one
// finalanimal.com/instrument uses) on a video element. cables' own
// MpHandTracking still loads the 2020 @mediapipe/hands 0.1 model.
// Only tracking happens here; which hand plays what is decided in the patch.
// Per hand: points and skeleton lines in the same -1..1 format as MpHand, and
// MediaPipe's "Left"/"Right" label. A hand that isn't seen keeps its last
// points and gets an empty label.
const
    inEle = op.inObject("Element", null, "element"),
    inMax = op.inInt("Max Hands", 2),
    outFound = op.outNumber("Found Hands"),
    outLabel1 = op.outString("Hand 1 Label"),
    outPoints1 = op.outArray("Hand 1 Points"),
    outLines1 = op.outArray("Hand 1 Lines"),
    outLabel2 = op.outString("Hand 2 Label"),
    outPoints2 = op.outArray("Hand 2 Points"),
    outLines2 = op.outArray("Hand 2 Lines");

const BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1";
const MODEL = (/(^|\.)finalanimal\.com$|\.pages\.dev$/.test(location.hostname) ? "/instrument/cables/hand_landmarker-f16-v1.task" : "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task");
// skeleton as six strokes (thumb, four fingers, knuckles) for a thick-line
// SplineMesh, which takes a list of strokes
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]];
const outs = [[outLabel1, outPoints1, outLines1], [outLabel2, outPoints2, outLines2]];
let tracker = null, video = null, lastTs = 0;

async function load()
{
    const vision = await import(BASE + "/vision_bundle.mjs");
    const files = await vision.FilesetResolver.forVisionTasks(BASE + "/wasm");
    for (const delegate of ["GPU", "CPU"])
    {
        try
        {
            tracker = await vision.HandLandmarker.createFromOptions(files, {
                "baseOptions": { "modelAssetPath": MODEL, delegate }, "runningMode": "VIDEO", "numHands": maxHands() });
            return;
        }
        catch (e) { op.log("hand model on " + delegate + " failed", e); }
    }
}

// one-hand mode tracks one hand: quicker, and a second hand can't steal the tune
function maxHands() { return Math.max(1, Math.min(2, inMax.get() || 2)); }
inMax.onChange = () => { if (tracker) tracker.setOptions({ "numHands": maxHands() }); };

inEle.onChange = () =>
{
    video = inEle.get();
    if (video && video.tagName === "VIDEO" && !tracker) load().then(next);
};

function next() { if (tracker && video) video.requestVideoFrameCallback(frame); }

function frame()
{
    if (video.readyState >= 2)
    {
        lastTs = Math.max(performance.now(), lastTs + 1);
        const res = tracker.detectForVideo(video, lastTs);
        outFound.set(res.landmarks.length);
        for (let h = 0; h < 2; h++)
        {
            const [label, points, lines] = outs[h], lm = res.landmarks[h];
            label.set(lm ? res.handedness[h][0].categoryName : "");
            if (!lm) continue;
            const p = lm.flatMap((l) => [(l.x - 0.5) * 2, -(l.y - 0.5) * 2, 0]);
            points.setRef(p);
            lines.setRef(BONES.map((s) => s.flatMap((i) => [p[i * 3], p[i * 3 + 1], 0])));
        }
    }
    next();
}

op.onDelete = () => { video = null; if (tracker) tracker.close(); };

}
};






// **************************************************************
// 
// Ops.Vars.VarSetNumber_v2
// 
// **************************************************************

Ops.Vars.VarSetNumber_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const val = op.inFloat("Value", 0);
op.varName = op.inDropDown("Variable", [], "", true);

new CABLES.VarSetOpWrapper(op, "number", val, op.varName);

}
};






// **************************************************************
// 
// Ops.Vars.VarGetNumber_v2
// 
// **************************************************************

Ops.Vars.VarGetNumber_v2= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const val = op.outNumber("Value");
op.varName = op.inDropDown("Variable", [], "", true);

new CABLES.VarGetOpWrapper(op, "number", op.varName, val);

const minimize = op.inTriggerButton("Assign to port");
minimize.setUiAttribs({ "hidePort": true });
minimize.onTriggered = () =>
{
    for (let i = val.links.length - 1; i >= 0; i--)
    {
        const p = val.links[i].getOtherPort(val);

        val.links[i].remove();
        p.setVariable(op.varName.get());
    }
    op.patch.deleteOp(op.id);
};

}
};






// **************************************************************
// 
// Ops.Math.TriggerMathExpression
// 
// **************************************************************

Ops.Math.TriggerMathExpression= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const inExec = op.inTrigger("Calculate"),
    inExpression = op.inString("Expression", "x*(y+z)"),

    inX = op.inFloat("X", 0),
    inY = op.inFloat("Y", 0),
    inZ = op.inFloat("Z", 0),
    inW = op.inFloat("W", 0),

    inA = op.inFloat("A", 0),
    inB = op.inFloat("B", 0),
    inC = op.inFloat("C", 0),
    inD = op.inFloat("D", 0),

    inI = op.inFloat("I", 0),

    next = op.outTrigger("Next"),
    outResult = op.outNumber("Result"),
    outExpressionIsValid = op.outBool("Expression Valid");

op.setPortGroup("Parameters", [inA, inB, inC, inD, inX, inY, inZ, inW, inI]);

let currentFunction = inExpression.get();
let functionValid = false;

inExec.onTriggered = evaluateFunction;
inExpression.onChange = createFunction;

createFunction();

function createFunction()
{
    try
    {
        currentFunction = new Function("m", "a", "b", "c", "d", "x", "y", "z", "w", "i", "with(m) { return " + inExpression.get() + " }");

        functionValid = true;
        // evaluateFunction();
        outExpressionIsValid.set(functionValid);
    }
    catch (e)
    {
        functionValid = false;
        outExpressionIsValid.set(functionValid);
        if (e instanceof ReferenceError || e instanceof SyntaxError) return;
    }
}

function evaluateFunction()
{
    if (functionValid)
    {
        outResult.set(currentFunction(Math, inA.get(), inB.get(), inC.get(), inD.get(), inX.get(), inY.get(), inZ.get(), inW.get(), inI.get()));
        if (!inExpression.get()) outResult.set(0);
    }

    outExpressionIsValid.set(functionValid);
    next.trigger();
}

}
};






// **************************************************************
// 
// Ops.Number.Number
// 
// **************************************************************

Ops.Number.Number= class extends CABLES.Op 
{
constructor()
{
super(...arguments);
const op=this;
const
    v = op.inFloat("value"),
    result = op.outNumber("result");

v.onChange = exec;

let isLinked = false;
v.onLinkChanged = () =>
{

    /* minimalcore:start */
    if (!isLinked && v.isLinked()) op.setUiAttribs({ "extendTitle": null });

    /* minimalcore:end */

    isLinked = v.isLinked();
};

function exec()
{

    /* minimalcore:start */
    if (CABLES.UI && !isLinked) op.setUiAttribs({ "extendTitle": Math.round(10000 * v.get()) / 10000 });

    /* minimalcore:end */

    result.set(Number(v.get()));
}

}
};





window.addEventListener('load', function(event) {
CABLES.jsLoaded=new Event('CABLES.jsLoaded');
document.dispatchEvent(CABLES.jsLoaded);
});
