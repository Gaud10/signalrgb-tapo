var LightingMode    = "Canvas";
var forcedColor     = "0099ff";
var brightnessScale = "100";

const HOST     = "127.0.0.1";
const PORT     = 8000;
const PASSWORD = "1234567890abcdef1234567890abcdef";

let FRAME_SKIP  = 6;
let MIN_DELTA   = 3;

let sessionToken   = PASSWORD;
let frameCounter   = 0;
let requestPending = false;
let lastHue        = -1;
let lastSat        = -1;
let lastBri        = -1;

export function Name()      { return "Tapo"; }
export function Publisher() { return "SignalRGB Community"; }
export function Version()   { return "3.0.0"; }
export function Type()      { return "network"; }
export function SubdeviceController() { return true; }
export function ImageUrl() { return "https://i.ibb.co/0ytq0n9Q/tapo.jpg"; }
export function DefaultPosition() { return [0, 0]; }
export function DefaultScale()    { return 1.0; }
export function Size() { return [1, 1]; }

function deviceCaps(type) {
    const t = type.toLowerCase();
    if (/^l9(00|20|30)/.test(t)) return { color: true,  dim: true,  leds: 40 };
    if (/^l(530|535|630)/.test(t)) return { color: true,  dim: true,  leds: 1  };
    if (/^l(510|520|610)/.test(t)) return { color: false, dim: true,  leds: 1  };
    return                                 { color: false, dim: false, leds: 1  };
}

export function DiscoveryService() {
    const disc = this;
    let discoveryToken = PASSWORD;
    this.IconUrl = "https://i.ibb.co/0ytq0n9Q/tapo.jpg";
    let host     = HOST;
    let port     = PORT;
    let password = PASSWORD;

    this.Initialize = function() {
        const savedHost      = service.getSetting("tapoRest",   "host");
        const savedPort      = service.getSetting("tapoRest",   "port");
        const savedPass      = service.getSetting("tapoRest",   "password");
        const savedFrameSkip = service.getSetting("tapoRender", "frameSkip");
        const savedMinDelta  = service.getSetting("tapoRender", "minDelta");

        if (savedHost) host      = savedHost;
        if (savedPort) port      = parseInt(savedPort, 10) || PORT;
        if (savedPass) password  = savedPass;
        if (savedFrameSkip) FRAME_SKIP = parseInt(savedFrameSkip, 10) || FRAME_SKIP;
        if (savedMinDelta !== undefined && savedMinDelta !== "") {
            const parsedMin = parseInt(savedMinDelta, 10);
            if (!isNaN(parsedMin)) MIN_DELTA = parsedMin;
        }

        disc.host      = host;
        disc.port      = port;
        disc.password  = password;
        disc.frameSkip = FRAME_SKIP;
        disc.minDelta  = MIN_DELTA;
        discoveryToken = password || PASSWORD;

        service.log("[Tapo] Connecting to tapo-rest @ " + host + ":" + port + " (bearer auth bypass)");
        fetchDevices();
    };

    this.Update = function() {
        for (const cont of service.controllers) {
            const bridge = cont.obj;
            if (!bridge.announced) {
                bridge.announced = true;
                service.announceController(bridge);
            }
        }
    };

    this.Discovered = function(value) {
        if (service.getController(value.id) === undefined) {
            service.addController(new TapoBridge(value));
        }
    };

    this.setServerConfig = function(newHost, newPort, newPassword) {
        host     = newHost           || host;
        port     = parseInt(newPort, 10) || port;
        password = newPassword       || password;

        service.saveSetting("tapoRest", "host",     host);
        service.saveSetting("tapoRest", "port",     String(port));
        service.saveSetting("tapoRest", "password", password);

        disc.host     = host;
        disc.port     = port;
        disc.password = password;
        discoveryToken = password || PASSWORD;

        for (const cont of service.controllers) {
            service.removeController(cont);
        }
        fetchDevices();
    };

    this.setRenderConfig = function(newFrameSkip, newMinDelta) {
        const fs = parseInt(newFrameSkip, 10);
        const md = parseInt(newMinDelta, 10);
        if (!isNaN(fs) && fs >= 1) FRAME_SKIP = fs;
        if (!isNaN(md) && md >= 0) MIN_DELTA  = md;

        service.saveSetting("tapoRender", "frameSkip", String(FRAME_SKIP));
        service.saveSetting("tapoRender", "minDelta",  String(MIN_DELTA));

        disc.frameSkip = FRAME_SKIP;
        disc.minDelta  = MIN_DELTA;

        for (const cont of service.controllers) {
            cont.obj.frameSkip = FRAME_SKIP;
            cont.obj.minDelta  = MIN_DELTA;
        }
    };

    function fetchDevices() {
        const token = discoveryToken || password || PASSWORD;
        const xhr = new XMLHttpRequest();
        xhr.open("GET", `http://${host}:${port}/devices`, true);
        if (token) xhr.setRequestHeader("Authorization", "Bearer " + token);
        xhr.onreadystatechange = function() {
            if (xhr.readyState !== 4) return;
            service.log("[Tapo] /devices -> HTTP " + xhr.status + " - " + xhr.responseText);
            if (xhr.status === 200) {
                let devices = [];
                try {
                    const parsed = JSON.parse(xhr.responseText);
                    devices = Array.isArray(parsed) ? parsed : (parsed.devices || []);
                } catch (err) {
                    service.log("[Tapo] Failed to parse /devices JSON: " + err);
                    return;
                }
                for (const dev of devices) {
                    const devName = dev.name || dev.alias || "tapo-l535e";
                    const devType = (dev.device_type || dev.type || "l535").toLowerCase();
                    disc.Discovered({
                        id:         host + ":" + port + "/" + devName,
                        name:       "Tapo " + devType.toUpperCase() + " - " + devName,
                        ip:         host,
                        port:       port,
                        password:   token,
                        deviceName: devName,
                        deviceType: devType,
                        frameSkip:  FRAME_SKIP,
                        minDelta:   MIN_DELTA,
                    });
                }
            }
        };
        xhr.send();
    }
}

class TapoBridge {
    constructor(value) {
        this.id         = value.id;
        this.name       = value.name;
        this.ip         = value.ip;
        this.port       = value.port;
        this.password   = value.password;
        this.deviceName = value.deviceName;
        this.deviceType = value.deviceType;
        this.frameSkip  = value.frameSkip !== undefined ? value.frameSkip : FRAME_SKIP;
        this.minDelta   = value.minDelta  !== undefined ? value.minDelta  : MIN_DELTA;
        this.announced  = false;
    }
}

export function ControllableParameters() {
    return [
        { property: "LightingMode", group: "lighting", label: "Lighting Mode", type: "combobox", values: ["Canvas", "Forced"], default: "Canvas" },
        { property: "forcedColor", group: "lighting", label: "Forced Color", type: "color", default: "0099ff" },
        { property: "brightnessScale", group: "lighting", label: "Brightness (%)", type: "number", min: "1", max: "100", step: "1", default: "100" }
    ];
}

export function Initialize() {
    const caps = deviceCaps(controller.deviceType);
    device.setName(controller.name);
    device.addChannel("Strip", caps.leds);
    sessionToken = controller.password || PASSWORD;
}

export function Render() {
    if (!sessionToken) sessionToken = controller.password || PASSWORD;

    frameCounter++;
    if (frameCounter < controller.frameSkip) return;
    frameCounter = 0;
    if (requestPending) return;

    const [r, g, b] = LightingMode === "Forced" ? hexToRgb(forcedColor) : averageCanvas();
    const [h, s, v] = rgbToHsv(r, g, b);
    const scaledBri = Math.round(v * (parseInt(brightnessScale, 10) / 100));
    const minDelta  = controller.minDelta;

    if (Math.abs(h - lastHue) < minDelta && Math.abs(s - lastSat) < minDelta && Math.abs(scaledBri - lastBri) < minDelta) return;

    lastHue = h;
    lastSat = s;
    lastBri = scaledBri;
    sendColor(h, s, scaledBri);
}

export function Shutdown() {
    const dt = controller.deviceType.toLowerCase();
    const dn = controller.deviceName;
    const caps = deviceCaps(dt);
    if (caps.color) {
        httpGet(`/actions/${dt}/set-color-temperature?device=${dn}&color_temperature=3000`, null);
    } else {
        httpGet(`/actions/${dt}/off?device=${dn}`, null);
    }
}

function httpRequest(method, path, bodyObj, callback) {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `http://${controller.ip}:${controller.port}${path}`, true);
    const token = sessionToken || controller.password || PASSWORD;
    if (token) xhr.setRequestHeader("Authorization", "Bearer " + token);
    if (bodyObj) xhr.setRequestHeader("Content-Type", "application/json");
    xhr.onreadystatechange = function() {
        if (xhr.readyState === 4 && callback) callback(xhr.status, xhr.responseText);
    };
    xhr.send(bodyObj ? JSON.stringify(bodyObj) : null);
}

function httpGet(path, callback) {
    httpRequest("GET", path, null, callback);
}

function sendColor(hue, saturation, bri) {
    const dt = controller.deviceType.toLowerCase();
    const dn = controller.deviceName;
    const caps = deviceCaps(dt);

    if (bri === 0) {
        requestPending = true;
        httpGet(`/actions/${dt}/off?device=${dn}`, () => { requestPending = false; });
        return;
    }

    requestPending = true;
    httpGet(`/actions/${dt}/on?device=${dn}`, (s1) => {
        if (s1 === 401) { requestPending = false; return; }
        if (caps.color) {
            httpGet(`/actions/${dt}/set-hue-saturation?device=${dn}&hue=${hue}&saturation=${saturation}`, (s2) => {
                if (s2 === 401) { requestPending = false; return; }
                httpGet(`/actions/${dt}/set-brightness?device=${dn}&level=${bri}`, () => { requestPending = false; });
            });
        } else if (caps.dim) {
            httpGet(`/actions/${dt}/set-brightness?device=${dn}&level=${bri}`, () => { requestPending = false; });
        } else {
            requestPending = false;
        }
    });
}

function averageCanvas() {
    const colors = device.channel("Strip").getColors("Inline");
    const count  = colors.length / 3;
    let rSum = 0, gSum = 0, bSum = 0;
    for (let i = 0; i < colors.length; i += 3) {
        rSum += colors[i];
        gSum += colors[i + 1];
        bSum += colors[i + 2];
    }
    return [Math.round(rSum / count), Math.round(gSum / count), Math.round(bSum / count)];
}

function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), diff = max - min;
    let h = 0;
    if (diff !== 0) {
        if (max === r) h = 60 * (((g - b) / diff) % 6);
        else if (max === g) h = 60 * (((b - r) / diff) + 2);
        else h = 60 * (((r - g) / diff) + 4);
    }
    if (h < 0) h += 360;
    const s = max === 0 ? 0 : (diff / max) * 100;
    const v = max * 100;
    return [Math.round(h), Math.round(s), Math.round(v)];
}

function hexToRgb(hex) {
    const n = parseInt(hex.replace("#", ""), 16);
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}
