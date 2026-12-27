// Allt som har med mobilens kamera att göra.
//
// Vidvinkeln nås på olika sätt: iPhone visar den som en egen kamera i listan,
// många Android-mobiler når den genom att zooma ut under 1x. Vi stödjer båda.

export class Kamera {
    constructor(video) {
        this.video = video;
        this.spar = null;      // videospåret från kameran ("track")
        this.zoom = 1;
    }

    // Startar en viss kamera, eller den senast använda om inget id anges.
    async starta(deviceId) {
        // Många mobiler klarar bara en kamera åt gången, så stäng den gamla först.
        this.spar?.stop();

        const senaste = localStorage.getItem("dart.kamera");
        const val = deviceId
            ? { deviceId: { exact: deviceId } }
            : { facingMode: "environment", ...(senaste && { deviceId: { ideal: senaste } }) };

        const strom = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { ...val, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });

        this.spar = strom.getVideoTracks()[0];
        this.video.srcObject = strom;
        await this.video.play();

        if (this.id) localStorage.setItem("dart.kamera", this.id);

        // Återställ den zoom som användes senast med den här kameran.
        this.zoom = this.spar.getSettings().zoom ?? 1;
        const sparadZoom = Number(localStorage.getItem("dart.zoom." + this.spar.label));
        if (this.zoomgranser && sparadZoom) await this.sattZoom(sparadZoom);
    }

    get id() {
        return this.spar?.getSettings().deviceId;
    }

    // { min, max, step }, eller null om webbläsaren inte kan styra zoomen.
    get zoomgranser() {
        const zoom = this.spar?.getCapabilities?.().zoom;
        return zoom && zoom.max > zoom.min ? zoom : null;
    }

    async sattZoom(varde) {
        const { min, max } = this.zoomgranser;
        const zoom = Math.min(max, Math.max(min, varde));
        await this.spar.applyConstraints({ advanced: [{ zoom }] });
        this.zoom = zoom;
        localStorage.setItem("dart.zoom." + this.spar.label, zoom);
    }

    // Namnen syns först när användaren har godkänt kameran.
    async lista() {
        const enheter = await navigator.mediaDevices.enumerateDevices();
        return enheter
            .filter(e => e.kind === "videoinput")
            .map((e, i) => ({ id: e.deviceId, namn: e.label || `Kamera ${i + 1}` }));
    }

    // En kalibrering gäller bara för samma kamera, upplösning och zoom.
    get nyckel() {
        const { videoWidth: b, videoHeight: h } = this.video;
        return `dart.kalibrering.${this.spar.label}|${b}x${h}|${this.zoom.toFixed(2)}`;
    }
}
