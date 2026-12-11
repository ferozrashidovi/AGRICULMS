"use client";

import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";

export default function VoiceNote({ file, onChange, t }: {
  file: Blob | null; onChange: (file: Blob | null) => void; t: (bn: string, en: string) => string;
}) {
  const recorder = useRef<MediaRecorder | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [recording, setRecording] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState<"microphone" | "file">();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    queueMicrotask(() => setPreview(url));
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    const limit = window.setTimeout(() => { if (recorder.current?.state === "recording") recorder.current.stop(); }, 120000);
    return () => { window.clearInterval(timer); window.clearTimeout(limit); };
  }, [recording]);
  useEffect(() => () => {
    if (recorder.current) {
      recorder.current.onstop = null;
      recorder.current.stream.getTracks().forEach((track) => track.stop());
    }
  }, []);

  function pick(value: Blob) {
    if (!value.size || value.size > 5 * 1024 * 1024 || !/^audio\/(webm|ogg|mpeg|mp4|wav|x-wav)(;|$)/.test(value.type)) {
      setError("file");
      return;
    }
    setError(undefined);
    onChange(value);
  }
  async function start() {
    setRequesting(true);
    setError(undefined);
    let stream: MediaStream | undefined;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw Error();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type));
      if (!mime) throw Error();
      const active = new MediaRecorder(stream, { mimeType: mime });
      recorder.current = active;
      const chunks: Blob[] = [];
      active.ondataavailable = (event) => chunks.push(event.data);
      active.onstop = () => {
        active.stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        pick(new Blob(chunks, { type: active.mimeType }));
      };
      active.start();
      setSeconds(0);
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      setError("microphone");
    } finally {
      setRequesting(false);
    }
  }

  return <fieldset className="grid gap-2">
    <legend>{t("ভয়েস বার্তা", "Voice message")}</legend>
    <div className="flex flex-wrap items-center gap-2">
      {recording ? <><button type="button" className="secondary" onClick={() => recorder.current?.stop()}>{t("থামান", "Stop")}</button><output>{seconds}s / 120s</output></>
        : <button type="button" className="secondary gap-2" disabled={requesting} onClick={start}><Mic size={19} aria-hidden="true" />
          {file ? t("আবার রেকর্ড করুন", "Record again") : t("রেকর্ড করুন", "Record")}</button>}
      {file && !recording && <button type="button" className="secondary" onClick={() => onChange(null)}>{t("বাদ দিন", "Discard")}</button>}
    </div>
    {!recording && <label className="grid gap-1">{t("অডিও ফাইল (সর্বোচ্চ ৫ MB)", "Audio file (up to 5 MB)")}
      <input type="file" accept="audio/*" className="account-input min-w-0" onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        if (file) pick(file);
        event.currentTarget.value = "";
      }} /></label>}
    {file && preview && <audio controls src={preview} className="max-w-full" aria-label={t("রেকর্ড শুনুন", "Listen to recording")} />}
    {error && <p role="alert">{error === "microphone" ? t("মাইক্রোফোন পাওয়া যায়নি। অডিও ফাইল দিন।", "Microphone unavailable. Upload an audio file.")
      : t("সমর্থিত অডিও ফাইল দিন। সর্বোচ্চ ৫ MB।", "Choose a supported audio file up to 5 MB.")}</p>}
  </fieldset>;
}
