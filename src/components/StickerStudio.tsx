import * as React from "react";
import {
  ChevronDown,
  Download,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Music,
  Play,
  Send,
  Smartphone,
  Sparkles,
  Square,
  Sticker,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  studioApi,
  mediaUrl,
  type ConversionResult,
} from "@/lib/sticker-converter";
import {
  normalizeWhatsAppPhone,
  sanitizeBaseName,
  clampTrimRange,
  updateTrimBounds,
  formatBytes,
  formatErrorMessage,
  formatSeconds,
  MAX_STICKER_DURATION,
  type FitMode,
} from "@/lib/sticker-utils";

type InputMode = "video" | "tiktok" | "image-audio";

interface TikTokMeta {
  id: string;
  title: string;
  duration: number;
  size: number;
  previewUrl: string;
}

function usePreview(file: File | null) {
  const [url, setUrl] = React.useState("");
  React.useEffect(() => {
    const next = file ? URL.createObjectURL(file) : "";
    setUrl(next);
    return () => {
      if (next) URL.revokeObjectURL(next);
    };
  }, [file]);
  return url;
}

export function StickerStudio() {
  const [mode, setMode] = React.useState<InputMode>("video");
  const [videoFile, setVideoFile] = React.useState<File | null>(null);
  const [imageFile, setImageFile] = React.useState<File | null>(null);
  const [audioFile, setAudioFile] = React.useState<File | null>(null);

  const [tiktokUrl, setTiktokUrl] = React.useState("");
  const [tiktokMeta, setTiktokMeta] = React.useState<TikTokMeta | null>(null);
  const [isFetchingTikTok, setIsFetchingTikTok] = React.useState(false);

  const [videoAudio, setVideoAudio] = React.useState<File | null>(null);
  const [audioStart, setAudioStart] = React.useState(0);
  const videoAudioUrl = usePreview(videoAudio);
  const videoPreviewUrl = usePreview(videoFile);
  const imagePreviewUrl = usePreview(imageFile);
  const audioPreviewUrl = usePreview(audioFile);

  const [volume, setVolume] = React.useState(100);
  const [mediaDuration, setMediaDuration] =
    React.useState<number>(MAX_STICKER_DURATION);
  const [trimRange, setTrimRange] = React.useState<[number, number]>([0, 6]);
  const [startInput, setStartInput] = React.useState("0");
  const [endInput, setEndInput] = React.useState("6");
  const [fitMode, setFitMode] = React.useState<FitMode>("cover");
  const [fps, setFps] = React.useState<number>(12);
  const [isPlayingSegment, setIsPlayingSegment] = React.useState(false);

  const [isProcessing, setIsProcessing] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [statusText, setStatusText] = React.useState("");
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState("");
  const [waPhone, setWaPhone] = React.useState("");
  const [connection, setConnection] = React.useState("disconnected");
  const [qr, setQr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [ready, setReady] = React.useState(false);

  const sourceVideoRef = React.useRef<HTMLVideoElement>(null);
  const previewAudio = React.useRef<HTMLAudioElement>(null);
  const previewImage = React.useRef<HTMLImageElement>(null);
  const resultSectionRef = React.useRef<HTMLDivElement>(null);
  const [result, setResult] = React.useState<ConversionResult | null>(null);

  const videoInputRef = React.useRef<HTMLInputElement>(null);
  const imageInputRef = React.useRef<HTMLInputElement>(null);
  const audioInputRef = React.useRef<HTMLInputElement>(null);
  const videoSoundInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    let active = true;
    studioApi("init")
      .then((data) => {
        if (active) {
          setReady(true);
          setConnection(data.status);
          setQr(data.qr || "");
        }
      })
      .catch((error) => {
        if (active) setErrorMsg(formatErrorMessage(error));
      });
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    if (!ready || (!isProcessing && connection === "disconnected")) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const data = await studioApi("status");
        if (!active) return;
        setConnection(data.status);
        setQr(data.qr || "");
        if (data.progress) setProgress(data.progress);
        if (data.errorText) setErrorMsg(data.errorText);
      } catch (err) {
        if (active) setErrorMsg(formatErrorMessage(err));
      }
      if (active) timer = setTimeout(poll, 1500);
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [connection, isProcessing, ready]);

  React.useEffect(
    () => () => {
      if (result) {
        URL.revokeObjectURL(result.visual);
        URL.revokeObjectURL(result.audio);
      }
    },
    [result],
  );

  React.useEffect(() => {
    setStartInput(String(trimRange[0]));
    setEndInput(String(trimRange[1]));
  }, [trimRange]);

  React.useEffect(() => {
    setResult(null);
    setNotice("");
    setErrorMsg(null);
  }, [
    mode,
    videoFile,
    tiktokMeta,
    imageFile,
    audioFile,
    fitMode,
    fps,
    trimRange,
    volume,
    videoAudio,
    audioStart,
  ]);

  function handleMediaDurationLoaded(dur: number) {
    const valid = Number.isFinite(dur) && dur > 0 ? dur : MAX_STICKER_DURATION;
    setMediaDuration(valid);
    setTrimRange([0, Number(Math.min(valid, 6).toFixed(1))]);
    setIsPlayingSegment(false);
  }

  function handleTrimSliderChange(values: number[]) {
    if (values.length < 2) return;
    let [start, end] = values;
    if (end - start < 0.5) {
      end = Math.min(mediaDuration, start + 0.5);
    }
    if (end - start > MAX_STICKER_DURATION) {
      if (start !== trimRange[0]) {
        end = start + MAX_STICKER_DURATION;
      } else {
        start = end - MAX_STICKER_DURATION;
      }
    }
    setTrimRange([
      Number(Math.max(0, start).toFixed(1)),
      Number(Math.min(mediaDuration, end).toFixed(1)),
    ]);
  }

  function handleTrimNumberChange(edge: "start" | "end", raw: string) {
    if (edge === "start") setStartInput(raw);
    else setEndInput(raw);
    if (raw.trim() === "") return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    setTrimRange((prev) => updateTrimBounds(prev, edge, parsed, mediaDuration));
  }

  function commitTrimInput(edge: "start" | "end") {
    const raw = edge === "start" ? startInput : endInput;
    const parsed = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(parsed)) {
      setStartInput(String(trimRange[0]));
      setEndInput(String(trimRange[1]));
      return;
    }
    setTrimRange((prev) => updateTrimBounds(prev, edge, parsed, mediaDuration));
  }

  async function handleFetchTikTok(e?: React.FormEvent) {
    e?.preventDefault();
    if (!ready || isFetchingTikTok || isProcessing || busy) return;
    setIsFetchingTikTok(true);
    setErrorMsg(null);
    setNotice("");
    setResult(null);
    try {
      const data = await studioApi(
        "tiktok",
        JSON.stringify({ url: tiktokUrl }),
      );
      setTiktokMeta({
        id: data.id,
        title: data.title,
        duration: data.duration,
        size: data.size,
        previewUrl: `/api/tiktok?id=${encodeURIComponent(data.id)}`,
      });
      if (data.duration > 0) {
        handleMediaDurationLoaded(data.duration);
      }
    } catch (err) {
      setErrorMsg(formatErrorMessage(err));
    } finally {
      setIsFetchingTikTok(false);
    }
  }

  function toggleSegmentPreview() {
    const video = sourceVideoRef.current;
    if (!video) return;
    if (isPlayingSegment) {
      video.pause();
      setIsPlayingSegment(false);
      return;
    }
    video.currentTime = trimRange[0];
    setIsPlayingSegment(true);
    void video.play().catch(() => setIsPlayingSegment(false));
  }

  const activeVideoUrl =
    mode === "video"
      ? videoPreviewUrl
      : mode === "tiktok"
        ? tiktokMeta?.previewUrl || ""
        : "";

  const hasSelectedMedia =
    mode === "video"
      ? Boolean(videoFile)
      : mode === "tiktok"
        ? Boolean(tiktokMeta)
        : Boolean(imageFile && audioFile);

  const canConvert =
    ready &&
    !isProcessing &&
    !busy &&
    !isFetchingTikTok &&
    hasSelectedMedia;

  async function handleConvert() {
    if (!canConvert) return;
    const trim = clampTrimRange(trimRange[0], trimRange[1], mediaDuration);
    const form = new FormData();

    let baseName = "sticker-wa";
    if (mode === "tiktok" && tiktokMeta) {
      form.set("mode", "video");
      form.set("tiktokId", tiktokMeta.id);
      baseName = sanitizeBaseName(tiktokMeta.title);
    } else if (mode === "video" && videoFile) {
      form.set("mode", "video");
      form.set("visual", videoFile);
      baseName = sanitizeBaseName(videoFile.name);
    } else if (imageFile && audioFile) {
      form.set("mode", "image-audio");
      form.set("visual", imageFile);
      form.set("audio", audioFile);
      baseName = sanitizeBaseName(imageFile.name);
    }

    if ((mode === "video" || mode === "tiktok") && videoAudio) {
      form.set("audio", videoAudio);
      form.set("audioStart", String(audioStart));
    }

    for (const [key, value] of Object.entries({
      fit: fitMode,
      fps,
      ...trim,
      volume: volume / 100,
    })) {
      form.set(key, String(value));
    }

    setResult(null);
    setIsProcessing(true);
    setProgress(5);
    setErrorMsg(null);
    setNotice("");
    setStatusText("Memproses stiker & audio…");
    try {
      const data = await studioApi("convert", form);
      setResult({
        id: data.id,
        visual: mediaUrl(data.visual, "image/webp"),
        audio: mediaUrl(data.audio, "audio/ogg"),
        name: baseName,
      });
      requestAnimationFrame(() => {
        resultSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      });
    } catch (err) {
      setErrorMsg(formatErrorMessage(err));
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleConnection(action: "connect" | "disconnect" | "send") {
    setBusy(true);
    setNotice("");
    setErrorMsg(null);
    try {
      const body =
        action === "send"
          ? JSON.stringify({
              phone: normalizeWhatsAppPhone(waPhone),
              id: result?.id,
            })
          : undefined;
      const data = await studioApi(action, body);
      if (action === "send") {
        setNotice("Stiker terkirim ke WhatsApp (" + data.messageId + ")");
      } else {
        setConnection(data.status);
        setQr("");
      }
    } catch (err) {
      setErrorMsg(formatErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const trimmedLength = Math.max(0.5, trimRange[1] - trimRange[0]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
      {/* Header minimalis */}
      <header className="flex flex-col gap-1.5">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Sticker WA Audio
        </h1>
        <p className="text-muted-foreground text-sm">
          Buat stiker WhatsApp bersuara dari video, link TikTok, atau gambar +
          audio.
        </p>
      </header>

      {/* Panduan ringkas 3 langkah (sangat membantu pengguna HP) */}
      <section
        aria-label="Cara penggunaan"
        className="grid gap-2 rounded-xl border bg-card/60 p-3 text-xs sm:grid-cols-3 sm:gap-4 sm:p-4"
      >
        <div className="flex items-start gap-2.5">
          <span className="bg-primary/15 text-primary flex size-5 shrink-0 items-center justify-center rounded-full font-semibold">
            1
          </span>
          <div>
            <p className="font-medium text-foreground">Pilih sumber media</p>
            <p className="text-muted-foreground">
              Upload video, tempel link TikTok, atau gabung gambar + audio.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <span className="bg-primary/15 text-primary flex size-5 shrink-0 items-center justify-center rounded-full font-semibold">
            2
          </span>
          <div>
            <p className="font-medium text-foreground">Tentukan detik audio</p>
            <p className="text-muted-foreground">
              Geser slider atau isi detik mulai &amp; selesai (maks. 10 detik).
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <span className="bg-primary/15 text-primary flex size-5 shrink-0 items-center justify-center rounded-full font-semibold">
            3
          </span>
          <div>
            <p className="font-medium text-foreground">Buat, unduh, atau kirim</p>
            <p className="text-muted-foreground">
              Unduh hasilnya atau scan QR WA dari perangkat lain untuk kirim.
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Panel Kiri: Sumber & Potong Detik */}
        <Card className="min-w-0 overflow-hidden lg:col-span-6">
          <CardHeader className="pb-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Upload className="size-4 text-primary" />
              Sumber &amp; Potong Klip
            </CardTitle>
            <CardDescription className="text-xs">
              Pilih metode input lalu tentukan bagian detik yang ingin dipakai.
            </CardDescription>
          </CardHeader>

          <CardContent className="min-w-0">
            <fieldset
              disabled={isProcessing || busy || isFetchingTikTok}
              inert={isProcessing || busy || isFetchingTikTok}
              className="min-w-0 w-full space-y-4"
            >
              <Tabs
                className="min-w-0 w-full"
                value={mode}
                onValueChange={(v) => {
                  setMode(v as InputMode);
                  setErrorMsg(null);
                  setIsPlayingSegment(false);
                }}
              >
                <TabsList className="grid w-full grid-cols-[1fr_1fr_1.3fr]">
                  <TabsTrigger
                    value="video"
                    className="gap-1 px-1.5 text-xs sm:gap-1.5 sm:px-3 sm:text-sm"
                  >
                    <Film className="size-3.5 shrink-0" />
                    <span>Video</span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="tiktok"
                    className="gap-1 px-1.5 text-xs sm:gap-1.5 sm:px-3 sm:text-sm"
                  >
                    <Link2 className="size-3.5 shrink-0" />
                    <span>TikTok</span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="image-audio"
                    className="gap-1 px-1.5 text-xs sm:gap-1.5 sm:px-3 sm:text-sm"
                  >
                    <ImageIcon className="size-3.5 shrink-0" />
                    <span>Foto+Audio</span>
                  </TabsTrigger>
                </TabsList>

                {/* Tab 1: Upload Video */}
                <TabsContent value="video" className="min-w-0 space-y-3 pt-1">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => videoInputRef.current?.click()}
                    onKeyDown={(e) =>
                      e.key === "Enter" && videoInputRef.current?.click()
                    }
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const file = e.dataTransfer.files?.[0];
                      if (file) setVideoFile(file);
                    }}
                    className="border-border/80 hover:border-primary/60 hover:bg-accent/40 flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed p-5 text-center transition-colors"
                  >
                    <Film className="size-7 text-primary/85" />
                    <div className="max-w-full truncate text-sm font-medium">
                      {videoFile
                        ? videoFile.name
                        : "Ketuk untuk pilih video dari galeri / file"}
                    </div>
                    <p className="text-muted-foreground text-xs">
                      {videoFile
                        ? formatBytes(videoFile.size)
                        : "MP4, MOV, WebM, MKV (maks. 32 MB)"}
                    </p>
                    <Input
                      ref={videoInputRef}
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setVideoFile(file);
                      }}
                    />
                  </div>
                </TabsContent>

                {/* Tab 2: Link TikTok */}
                <TabsContent value="tiktok" className="min-w-0 space-y-3 pt-1">
                  <form
                    onSubmit={handleFetchTikTok}
                    className="flex min-w-0 flex-col gap-2 sm:flex-row"
                  >
                    <div className="relative min-w-0 flex-1">
                      <Input
                        type="url"
                        inputMode="url"
                        value={tiktokUrl}
                        onChange={(e) => setTiktokUrl(e.target.value)}
                        placeholder="https://vt.tiktok.com/... atau tiktok.com/..."
                        className="pr-8"
                        aria-label="Link video TikTok"
                      />
                      {tiktokUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setTiktokUrl("");
                            setTiktokMeta(null);
                          }}
                          aria-label="Hapus link TikTok"
                          className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer"
                        >
                          <X className="size-4" />
                        </button>
                      )}
                    </div>
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={!ready || !tiktokUrl.trim() || isFetchingTikTok}
                      className="shrink-0 sm:w-auto"
                    >
                      {isFetchingTikTok ? (
                        <>
                          <Loader2 className="size-4 animate-spin" />
                          Mengambil…
                        </>
                      ) : (
                        "Ambil Video"
                      )}
                    </Button>
                  </form>

                  {tiktokMeta ? (
                    <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                        {tiktokMeta.title}
                      </span>
                      <span className="text-muted-foreground shrink-0">
                        {formatBytes(tiktokMeta.size)}
                      </span>
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      Salin tautan video TikTok dari tombol <strong>Bagikan → Salin Tautan</strong>, lalu tekan <strong>Ambil Video</strong> untuk memilih detiknya.
                    </p>
                  )}
                </TabsContent>

                {/* Tab 3: Gambar + Audio */}
                <TabsContent value="image-audio" className="min-w-0 space-y-3 pt-1">
                  <div className="min-w-0 space-y-1.5">
                    <Label className="text-xs">Gambar atau GIF</Label>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full min-w-0 justify-start"
                      onClick={() => imageInputRef.current?.click()}
                    >
                      <ImageIcon className="size-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1 truncate text-left">
                        {imageFile
                          ? `${imageFile.name} (${formatBytes(imageFile.size)})`
                          : "Pilih gambar (PNG, JPG, WebP, GIF)"}
                      </span>
                    </Button>
                    <Input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setImageFile(file);
                      }}
                    />
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <Label className="text-xs">Suara / Audio</Label>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full min-w-0 justify-start"
                      onClick={() => audioInputRef.current?.click()}
                    >
                      <Music className="size-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1 truncate text-left">
                        {audioFile
                          ? `${audioFile.name} (${formatBytes(audioFile.size)})`
                          : "Pilih audio (MP3, WAV, OGG, M4A)"}
                      </span>
                    </Button>
                    <Input
                      ref={audioInputRef}
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setAudioFile(file);
                      }}
                    />
                  </div>
                </TabsContent>
              </Tabs>

              {/* Preview Video (Upload atau TikTok) */}
              {activeVideoUrl && (
                <div className="space-y-2">
                  <div className="overflow-hidden rounded-xl border bg-black">
                    <video
                      ref={sourceVideoRef}
                      src={activeVideoUrl}
                      controls
                      playsInline
                      className="mx-auto max-h-56 w-full object-contain"
                      onLoadedMetadata={(e) =>
                        handleMediaDurationLoaded(e.currentTarget.duration)
                      }
                      onTimeUpdate={(e) => {
                        if (
                          isPlayingSegment &&
                          e.currentTarget.currentTime >= trimRange[1]
                        ) {
                          e.currentTarget.pause();
                          setIsPlayingSegment(false);
                        }
                      }}
                      onPause={() => setIsPlayingSegment(false)}
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={toggleSegmentPreview}
                  >
                    {isPlayingSegment ? (
                      <>
                        <Square className="size-3.5" />
                        Hentikan preview potongan
                      </>
                    ) : (
                      <>
                        <Play className="size-3.5" />
                        Putar detik terpilih ({formatSeconds(trimRange[0])} –{" "}
                        {formatSeconds(trimRange[1])})
                      </>
                    )}
                  </Button>
                </div>
              )}

              {/* Preview Gambar + Audio */}
              {mode === "image-audio" &&
                (imagePreviewUrl || audioPreviewUrl) && (
                  <div className="space-y-2.5 rounded-xl border bg-muted/30 p-3">
                    {imagePreviewUrl && (
                      <img
                        src={imagePreviewUrl}
                        alt="Preview gambar stiker"
                        className="mx-auto max-h-40 rounded-lg object-contain"
                      />
                    )}
                    {audioPreviewUrl && (
                      <audio
                        src={audioPreviewUrl}
                        controls
                        className="w-full"
                        onLoadedMetadata={(e) =>
                          handleMediaDurationLoaded(e.currentTarget.duration)
                        }
                      />
                    )}
                  </div>
                )}

              {/* Pengaturan Detik (Slider + Input Angka agar presisi di HP) */}
              <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs sm:text-sm">
                  <Label>Potong Klip (maks. {MAX_STICKER_DURATION}s)</Label>
                  <span className="text-primary font-mono text-xs">
                    {formatSeconds(trimRange[0])} – {formatSeconds(trimRange[1])}{" "}
                    ({trimmedLength.toFixed(1)}s)
                  </span>
                </div>
                <Slider
                  value={trimRange}
                  min={0}
                  max={Math.max(1, Number(mediaDuration.toFixed(1)))}
                  step={0.1}
                  minStepsBetweenThumbs={5}
                  onValueChange={handleTrimSliderChange}
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label
                      htmlFor="trim-start"
                      className="text-muted-foreground text-xs"
                    >
                      Mulai (detik)
                    </Label>
                    <Input
                      id="trim-start"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max={Math.max(0, Number((mediaDuration - 0.5).toFixed(1)))}
                      step="0.1"
                      value={startInput}
                      onChange={(e) =>
                        handleTrimNumberChange("start", e.target.value)
                      }
                      onBlur={() => commitTrimInput("start")}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label
                      htmlFor="trim-end"
                      className="text-muted-foreground text-xs"
                    >
                      Selesai (detik)
                    </Label>
                    <Input
                      id="trim-end"
                      type="number"
                      inputMode="decimal"
                      min="0.5"
                      max={Math.max(1, Number(mediaDuration.toFixed(1)))}
                      step="0.1"
                      value={endInput}
                      onChange={(e) =>
                        handleTrimNumberChange("end", e.target.value)
                      }
                      onBlur={() => commitTrimInput("end")}
                    />
                  </div>
                </div>
              </div>

              {/* Opsi Lanjutan Ringkas */}
              <details className="group rounded-xl border bg-muted/15 px-3.5 py-2.5">
                <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-medium text-foreground/90">
                  <span>
                    Pengaturan lanjutan ·{" "}
                    <span className="text-muted-foreground font-normal">
                      {fitMode === "cover" ? "Crop 1:1" : "Utuh"} · {fps} fps ·{" "}
                      Vol {volume}%
                    </span>
                  </span>
                  <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>

                <div className="mt-3 space-y-3.5 border-t pt-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <Label className="flex items-center gap-1.5">
                        <Volume2 className="size-3.5 text-muted-foreground" />
                        Volume audio
                      </Label>
                      <span className="text-muted-foreground font-mono">
                        {volume}%
                      </span>
                    </div>
                    <Slider
                      value={[volume]}
                      min={10}
                      max={200}
                      step={5}
                      onValueChange={(vals) => {
                        if (vals[0] != null) setVolume(vals[0]);
                      }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Rasio 512×512</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={fitMode === "cover" ? "default" : "outline"}
                        onClick={() => setFitMode("cover")}
                      >
                        Crop Penuh (1:1)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={fitMode === "contain" ? "default" : "outline"}
                        onClick={() => setFitMode("contain")}
                      >
                        Muat Utuh (Pad)
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">FPS Stiker WebP</Label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { value: 10, label: "10 fps" },
                        { value: 12, label: "12 fps" },
                        { value: 15, label: "15 fps" },
                      ].map((item) => (
                        <Button
                          key={item.value}
                          type="button"
                          size="sm"
                          variant={fps === item.value ? "default" : "outline"}
                          onClick={() => setFps(item.value)}
                        >
                          {item.label}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {(mode === "video" || mode === "tiktok") && (
                    <div className="space-y-2 border-t pt-3">
                      <Label htmlFor="video-sound" className="text-xs">
                        Ganti audio video (opsional)
                      </Label>
                      <Input
                        id="video-sound"
                        ref={videoSoundInputRef}
                        type="file"
                        accept=".mp3,.wav,.ogg,.m4a"
                        onChange={(e) => {
                          setVideoAudio(e.target.files?.[0] ?? null);
                          setAudioStart(0);
                        }}
                      />
                      {videoAudioUrl && (
                        <div className="space-y-2">
                          <audio
                            src={videoAudioUrl}
                            controls
                            className="w-full"
                          />
                          <div className="flex items-end gap-2">
                            <div className="flex-1 space-y-1">
                              <Label htmlFor="audio-start" className="text-xs">
                                Mulai audio (detik)
                              </Label>
                              <Input
                                id="audio-start"
                                type="number"
                                min="0"
                                step="0.1"
                                value={audioStart}
                                onChange={(e) =>
                                  setAudioStart(
                                    Math.max(0, Number(e.target.value)),
                                  )
                                }
                              />
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setVideoAudio(null);
                                setAudioStart(0);
                                if (videoSoundInputRef.current) {
                                  videoSoundInputRef.current.value = "";
                                }
                              }}
                            >
                              Suara asli
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </details>

              {isProcessing && (
                <div className="space-y-1.5 rounded-xl border bg-muted/30 p-3">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="size-3.5 animate-spin text-primary" />
                      {statusText}
                    </span>
                    <span>{progress}%</span>
                  </div>
                  <Progress value={progress} />
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {errorMsg}
                </div>
              )}

              <Button
                type="button"
                size="lg"
                className="w-full"
                disabled={!canConvert}
                onClick={handleConvert}
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Memproses stiker…
                  </>
                ) : (
                  <>
                    <Sparkles className="size-4" />
                    Buat stiker bersuara
                  </>
                )}
              </Button>
            </fieldset>
          </CardContent>
        </Card>

        {/* Panel Kanan: Preview Hasil & Kirim WhatsApp */}
        <div ref={resultSectionRef} className="min-w-0 lg:col-span-6">
          <Card className="h-full min-w-0">
            <CardHeader className="pb-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sticker className="size-4 text-primary" />
                Hasil &amp; Kirim ke WhatsApp
              </CardTitle>
              <CardDescription className="text-xs">
                Putar hasil stiker terlebih dahulu, lalu unduh atau kirim ke WA.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Hasil Konversi */}
              {result ? (
                <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
                  <div className="flex justify-center rounded-lg bg-background/60 p-3">
                    <img
                      ref={previewImage}
                      src={result.visual}
                      alt="Hasil stiker"
                      className="size-44 object-contain sm:size-48"
                    />
                  </div>
                  <audio ref={previewAudio} src={result.audio} />
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    onClick={async () => {
                      try {
                        const audio = previewAudio.current!;
                        const img = previewImage.current!;
                        audio.pause();
                        audio.currentTime = 0;
                        // A fresh URL restarts the animated WebP timeline.
                        const url = URL.createObjectURL(
                          await (await fetch(result.visual)).blob(),
                        );
                        try {
                          img.src = url;
                          await img.decode();
                          await audio.play();
                        } finally {
                          URL.revokeObjectURL(url);
                        }
                      } catch (err) {
                        setErrorMsg(formatErrorMessage(err));
                      }
                    }}
                  >
                    <Play className="size-4" />
                    Putar preview dengan suara
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" asChild>
                      <a href={result.visual} download={result.name + ".webp"}>
                        <Download className="size-4" />
                        Unduh WebP
                      </a>
                    </Button>
                    <Button variant="outline" asChild>
                      <a href={result.audio} download={result.name + ".ogg"}>
                        <Download className="size-4" />
                        Unduh Opus
                      </a>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="text-muted-foreground flex min-h-44 flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center text-sm">
                  <Sticker className="size-7 opacity-60" />
                  <p>Hasil stiker akan muncul di sini</p>
                </div>
              )}

              {/* Koneksi & Kirim WhatsApp */}
              <div className="space-y-3 rounded-xl border bg-muted/15 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div
                    aria-live="polite"
                    className="flex items-center gap-2 text-sm font-medium"
                  >
                    <span
                      className={`size-2 rounded-full ${
                        connection === "connected"
                          ? "bg-primary"
                          : connection === "connecting"
                            ? "bg-amber-400 animate-pulse"
                            : "bg-muted-foreground/50"
                      }`}
                    />
                    WhatsApp ·{" "}
                    {!ready
                      ? "Memeriksa…"
                      : connection === "connected"
                        ? "Terhubung"
                        : connection === "connecting"
                          ? "Menunggu QR"
                          : "Belum terhubung"}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!ready || busy || isProcessing}
                    onClick={() =>
                      handleConnection(
                        connection === "disconnected" ? "connect" : "disconnect",
                      )
                    }
                  >
                    {!ready
                      ? "Memeriksa…"
                      : connection === "disconnected"
                        ? "Hubungkan WA"
                        : "Putuskan"}
                  </Button>
                </div>

                {qr && (
                  <div className="flex flex-col items-center gap-2.5 pt-1">
                    <div className="rounded-xl bg-white p-2.5 shadow-sm">
                      <img
                        src={qr}
                        alt="Kode QR untuk menautkan WhatsApp"
                        className="size-44 sm:size-48"
                      />
                    </div>
                    <p className="text-muted-foreground flex items-start gap-1.5 text-center text-xs leading-relaxed">
                      <Smartphone className="mt-0.5 size-3.5 shrink-0 text-primary" />
                      <span>
                        Buka WhatsApp → <strong>Perangkat Tertaut</strong> →
                        pindai QR ini. Jika memakai 1 HP saja, buka web ini di
                        perangkat lain atau unduh file stiker di atas.
                      </span>
                    </p>
                  </div>
                )}

                {!qr && connection === "disconnected" && (
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    Hubungkan WhatsApp untuk mengirim stiker bersuara langsung
                    ke chat tujuan. Pemutaran suara bergantung pada dukungan WA
                    penerima.
                  </p>
                )}

                {result && (
                  <div className="space-y-2 border-t pt-3">
                    <Label htmlFor="wa-phone" className="text-xs">
                      Nomor WhatsApp tujuan
                    </Label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        id="wa-phone"
                        type="tel"
                        inputMode="tel"
                        value={waPhone}
                        onChange={(e) => setWaPhone(e.target.value)}
                        placeholder="081234567890"
                        className="flex-1"
                      />
                      <Button
                        type="button"
                        disabled={
                          busy ||
                          isProcessing ||
                          connection !== "connected" ||
                          !/^[+0-9 ()-]+$/.test(waPhone) ||
                          !/^[1-9]\d{6,14}$/.test(normalizeWhatsAppPhone(waPhone))
                        }
                        onClick={() => handleConnection("send")}
                      >
                        <Send className="size-4" />
                        Kirim Stiker
                      </Button>
                    </div>
                  </div>
                )}

                {notice && (
                  <p role="status" className="text-primary text-xs font-medium">
                    {notice}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
