"use client";

import { useEffect, useRef, useState } from "react";
import { BackgroundBlurProcessor } from "./backgroundBlur";

type Signal =
  | { type: "join"; from: string; to?: string | null; payload?: Record<string, unknown>; roomId: string; ts: number }
  | { type: "offer"; from: string; to?: string | null; payload: { sdp: RTCSessionDescriptionInit }; roomId: string; ts: number }
  | { type: "answer"; from: string; to?: string | null; payload: { sdp: RTCSessionDescriptionInit }; roomId: string; ts: number }
  | { type: "candidate"; from: string; to?: string | null; payload: { candidate: RTCIceCandidateInit }; roomId: string; ts: number }
  | { type: "leave"; from: string; to?: string | null; payload?: Record<string, unknown>; roomId: string; ts: number };

// Curated list of 256 distinct emojis for peer ID visualization
const EMOJI_MAP = [
  '😀','😃','😄','😁','😆','😅','🤣','😂','🙂','🙃','😉','😊','😇','🥰','😍','🤩',
  '😘','😗','😚','😙','😋','😛','😜','🤪','😝','🤑','🤗','🤭','🤫','🤔','🤐','🤨',
  '😐','😑','😶','😏','😒','🙄','😬','🤥','😌','😔','😪','🤤','😴','😷','🤒','🤕',
  '🤢','🤮','🤧','🥵','🥶','🥴','😵','🤯','🤠','🥳','😎','🤓','🧐','😕','😟','🙁',
  '☹️','😮','😯','😲','😳','🥺','😦','😧','😨','😰','😥','😢','😭','😱','😖','😣',
  '😞','😓','😩','😫','🥱','😤','😡','😠','🤬','😈','👿','💀','☠️','💩','🤡','👹',
  '👺','👻','👽','👾','🤖','😺','😸','😹','😻','😼','😽','🙀','😿','😾','🙈','🙉',
  '🙊','💋','💌','💘','💝','💖','💗','💓','💞','💕','💟','❣️','💔','❤️','🧡','💛',
  '💚','💙','💜','🤎','🖤','🤍','💯','💢','💥','💫','💦','💨','🕳️','💣','💬','👁️',
  '🗨️','🗯️','💭','💤','👋','🤚','🖐️','✋','🖖','👌','🤏','✌️','🤞','🤟','🤘','🤙',
  '👈','👉','👆','🖕','👇','☝️','👍','👎','✊','👊','🤛','🤜','👏','🙌','👐','🤲',
  '🤝','🙏','✍️','💅','🤳','💪','🦾','🦿','🦵','🦶','👂','🦻','👃','🧠','🦷','🦴',
  '👀','👁️','👅','👄','👶','🧒','👦','👧','🧑','👱','👨','🧔','👩','🧓','👴','👵',
  '🙍','🙎','🙅','🙆','💁','🙋','🧏','🙇','🤦','🤷','👮','🕵️','💂','👷','🤴','👸',
  '👳','👲','🧕','🤵','👰','🤰','🤱','👼','🎅','🤶','🦸','🦹','🧙','🧚','🧛','🧜',
  '🧝','🧞','🧟','💆','💇','🚶','🧍','🧎','🏃','💃','🕺','🕴️','👯','🧖','🧗','🤺'
];

// Convert peer ID to emoji representation (first 8 hex chars -> 4 emojis)
function peerIdToEmoji(peerId: string): string {
  const hex = peerId.slice(0, 8);
  let emojis = '';
  for (let i = 0; i < 8; i += 2) {
    const byte = parseInt(hex.slice(i, i + 2), 16);
    emojis += EMOJI_MAP[byte];
  }
  return emojis;
}

export default function RoomClient({ roomId }: { roomId: string }) {
  const [mounted, setMounted] = useState(false);
  const [peerId, setPeerId] = useState<string>("");

  const [remotePeerId, setRemotePeerId] = useState<string | null>(null);
  const remotePeerIdRef = useRef<string | null>(null); // Ref to track remotePeerId synchronously
  const [connected, setConnected] = useState(false);
  const [disconnected, setDisconnected] = useState(false);
  const wasConnectedRef = useRef(false); // Track if we were ever connected
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [remoteStarted, setRemoteStarted] = useState(false);
  const [remoteHasVideo, setRemoteHasVideo] = useState(false);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  
  // Network quality and call duration
  const [networkQuality, setNetworkQuality] = useState<'excellent' | 'good' | 'poor' | 'unknown'>('unknown');
  const [callDuration, setCallDuration] = useState(0);
  const [latency, setLatency] = useState<number>(0);
  const [packetLoss, setPacketLoss] = useState<number>(0);
  const callStartTimeRef = useRef<number | null>(null);
  
  // Local video aspect ratio
  const [localAspectRatio, setLocalAspectRatio] = useState<number>(16/9);
  
  // Background blur
  const [blurEnabled, setBlurEnabled] = useState(false);
  const blurProcessorRef = useRef<BackgroundBlurProcessor | null>(null);
  const originalStreamRef = useRef<MediaStream | null>(null);
  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);

  const ensuringRef = useRef<Promise<RTCPeerConnection> | null>(null);
  const unmountedRef = useRef(false);
  useEffect(() => () => { unmountedRef.current = true; }, []);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  // Perfect Negotiation flags
  const makingOfferRef = useRef(false);
  const ignoreOfferRef = useRef(false);
  const isPoliteRef = useRef(false);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);

  useEffect(() => {
    setMounted(true);
    
    // Get or generate peer ID from localStorage
    const PEER_ID_KEY = 'video-chat-peer-id';
    let storedPeerId = localStorage.getItem(PEER_ID_KEY);
    
    if (!storedPeerId) {
      storedPeerId = crypto.randomUUID();
      localStorage.setItem(PEER_ID_KEY, storedPeerId);
    }
    
    setPeerId(storedPeerId);
  }, []);

  // Start local video preview immediately
  useEffect(() => {
    if (!mounted) return;

    const startLocalVideo = async () => {
      try {
        if (!originalStreamRef.current) {
          const stream = await getLocalStream();
          originalStreamRef.current = stream;
          localStreamRef.current = stream;
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
          }
          console.log("[local] preview started");
        }
      } catch (err) {
        console.error("[local] failed to start preview:", err);
      }
    };

    startLocalVideo();
  }, [mounted]);

  // Update local video aspect ratio when metadata loads or video resizes
  useEffect(() => {
    const videoElement = localVideoRef.current;
    if (!videoElement) return;

    const updateAspectRatio = () => {
      if (videoElement.videoWidth && videoElement.videoHeight) {
        const aspectRatio = videoElement.videoWidth / videoElement.videoHeight;
        setLocalAspectRatio(aspectRatio);
        console.log("[local] aspect ratio updated:", aspectRatio);
      }
    };

    videoElement.addEventListener('loadedmetadata', updateAspectRatio);
    videoElement.addEventListener('resize', updateAspectRatio);

    // Try to get aspect ratio immediately if metadata is already loaded
    updateAspectRatio();

    return () => {
      videoElement.removeEventListener('loadedmetadata', updateAspectRatio);
      videoElement.removeEventListener('resize', updateAspectRatio);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localVideoRef.current]);

  // Handle background blur toggle
  useEffect(() => {
    const applyBlur = async () => {
      if (blurEnabled && originalStreamRef.current) {
        try {
          // Create hidden video element if not exists
          if (!hiddenVideoRef.current) {
            hiddenVideoRef.current = document.createElement('video');
            hiddenVideoRef.current.autoplay = true;
            hiddenVideoRef.current.muted = true;
            hiddenVideoRef.current.playsInline = true;
            hiddenVideoRef.current.style.display = 'none';
            document.body.appendChild(hiddenVideoRef.current);
          }
          
          // Set the original stream to hidden video
          hiddenVideoRef.current.srcObject = originalStreamRef.current;
          
          // Wait for video to be ready with proper dimensions
          await new Promise<void>((resolve) => {
            const checkReady = () => {
              if (hiddenVideoRef.current!.readyState >= 2 && 
                  hiddenVideoRef.current!.videoWidth > 0 && 
                  hiddenVideoRef.current!.videoHeight > 0) {
                resolve();
              } else if (hiddenVideoRef.current!.readyState < 2) {
                hiddenVideoRef.current!.onloadeddata = checkReady;
              } else {
                // Wait a bit and check again
                setTimeout(checkReady, 50);
              }
            };
            checkReady();
          });
          
          // Always create a fresh processor instance to avoid timestamp issues
          if (blurProcessorRef.current) {
            blurProcessorRef.current.stop();
          }
          blurProcessorRef.current = new BackgroundBlurProcessor();

          // Process the hidden video and get blurred stream
          const blurredStream = await blurProcessorRef.current.start(hiddenVideoRef.current);
          
          // Update the stream used for peer connection
          localStreamRef.current = blurredStream;
          
          // Show blurred stream in local preview
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = blurredStream;
            await localVideoRef.current.play().catch(err => console.error("Failed to play video:", err));
          }
          
          // Update existing peer connection tracks
          const pc = pcRef.current;
          if (pc) {
            const videoTrack = blurredStream.getVideoTracks()[0];
            const sender = pc.getSenders().find(s => s.track?.kind === 'video');
            if (sender && videoTrack) {
              await sender.replaceTrack(videoTrack);
            }
          }
        } catch (err) {
          console.error("Failed to enable blur:", err);
          setBlurEnabled(false);
        }
      } else if (!blurEnabled && blurProcessorRef.current) {
        blurProcessorRef.current.stop();
        blurProcessorRef.current = null;
        
        // Clean up hidden video
        if (hiddenVideoRef.current) {
          hiddenVideoRef.current.srcObject = null;
          if (hiddenVideoRef.current.parentNode) {
            hiddenVideoRef.current.parentNode.removeChild(hiddenVideoRef.current);
          }
          hiddenVideoRef.current = null;
        }
        
        // Restore original stream in local preview
        if (localVideoRef.current && originalStreamRef.current) {
          localVideoRef.current.srcObject = originalStreamRef.current;
        }
        
        // Restore original stream
        localStreamRef.current = originalStreamRef.current;
        
        // Update existing peer connection tracks
        const pc = pcRef.current;
        if (pc && originalStreamRef.current) {
          const videoTrack = originalStreamRef.current.getVideoTracks()[0];
          const sender = pc.getSenders().find(s => s.track?.kind === 'video');
          if (sender && videoTrack) {
            await sender.replaceTrack(videoTrack);
          }
        }
      }
    };

    applyBlur();
  }, [blurEnabled]);

  // Monitor network quality
  useEffect(() => {
    if (!connected || !pcRef.current) return;

    const interval = setInterval(async () => {
      const pc = pcRef.current;
      if (!pc || pc.connectionState !== 'connected') return;

      try {
        const stats = await pc.getStats();
        let packetLoss = 0;
        let rtt = 0;
        let hasStats = false;

        stats.forEach((report) => {
          if (report.type === 'inbound-rtp' && report.kind === 'video') {
            if (report.packetsLost && report.packetsReceived) {
              packetLoss = (report.packetsLost / (report.packetsLost + report.packetsReceived)) * 100;
              hasStats = true;
            }
          }
          if (report.type === 'candidate-pair' && report.state === 'succeeded') {
            if (report.currentRoundTripTime !== undefined) {
              rtt = report.currentRoundTripTime * 1000; // Convert to ms
              hasStats = true;
            }
          }
        });

        if (hasStats) {
          // Update metrics
          setLatency(Math.round(rtt));
          setPacketLoss(Math.round(packetLoss * 10) / 10); // Round to 1 decimal
          
          // Determine quality based on metrics
          if (packetLoss < 1 && rtt < 150) {
            setNetworkQuality('excellent');
          } else if (packetLoss < 3 && rtt < 300) {
            setNetworkQuality('good');
          } else {
            setNetworkQuality('poor');
          }
        }
      } catch (err) {
        console.error('[stats] error', err);
      }
    }, 2000); // Check every 2 seconds

    return () => clearInterval(interval);
  }, [connected]);

  // Adjust video quality based on network conditions
  useEffect(() => {
    if (!connected || !pcRef.current || networkQuality === 'unknown') return;

    const pc = pcRef.current;
    const sender = pc.getSenders().find(s => s.track?.kind === 'video');
    if (!sender) return;

    // Adjust encoding parameters based on network quality
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) return;

    // Set bitrate based on network quality
    // excellent: 2.5 Mbps, good: 1.5 Mbps, poor: 800 kbps
    const bitrateMap = {
      excellent: 2500000,  // 2.5 Mbps - high quality
      good: 1500000,       // 1.5 Mbps - medium quality
      poor: 800000         // 800 kbps - low quality but still decent
    };

    // Only modify maxBitrate, don't touch other properties
    params.encodings[0] = {
      ...params.encodings[0],
      maxBitrate: bitrateMap[networkQuality]
    };
    
    sender.setParameters(params).catch(err => {
      // Silently ignore errors as this is not critical
      console.warn('Could not adjust video quality:', err.message);
    });
  }, [connected, networkQuality]);

  // Update call duration
  useEffect(() => {
    if (!connected) {
      callStartTimeRef.current = null;
      setCallDuration(0);
      setLatency(0);
      setPacketLoss(0);
      setNetworkQuality('unknown');
      return;
    }

    const interval = setInterval(() => {
      if (callStartTimeRef.current) {
        setCallDuration(Math.floor((Date.now() - callStartTimeRef.current) / 1000));
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [connected]);

  const iceServers: RTCIceServer[] = [
    ...(process.env.NEXT_PUBLIC_STUN_URLS ? [{ urls: process.env.NEXT_PUBLIC_STUN_URLS.split(",") }] : []),
    ...(process.env.NEXT_PUBLIC_TURN_URLS
      ? [{
          urls: process.env.NEXT_PUBLIC_TURN_URLS.split(","),
          username: process.env.NEXT_PUBLIC_TURN_USERNAME,
          credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL,
        }]
      : []),
  ];

  function computePolite(otherId: string) {
    // Deterministic role: "higher" ID is polite
    isPoliteRef.current = peerId.localeCompare(otherId) < 0 ? false : true;
  }

  async function getLocalStream() {
    // Request high quality video with fallback
    const constraints = { 
      video: { 
        facingMode: "user",
        width: { ideal: 1920, max: 1920 },
        height: { ideal: 1080, max: 1080 },
        frameRate: { ideal: 30, max: 30 }
      }, 
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    };
    
    const md = navigator.mediaDevices as MediaDevices | undefined;
    if (md?.getUserMedia) {
      try {
        // Try to get high quality first
        return await md.getUserMedia(constraints);
      } catch {
        console.warn("Failed to get 1080p, trying 720p...");
        // Fallback to 720p
        const fallbackConstraints = {
          ...constraints,
          video: {
            ...constraints.video,
            width: { ideal: 1280 },
            height: { ideal: 720 }
          }
        };
        return await md.getUserMedia(fallbackConstraints);
      }
    }
    
    const n = navigator as Navigator & {
      getUserMedia?: (constraints: MediaStreamConstraints, success: (stream: MediaStream) => void, error: (err: Error) => void) => void;
      webkitGetUserMedia?: (constraints: MediaStreamConstraints, success: (stream: MediaStream) => void, error: (err: Error) => void) => void;
      mozGetUserMedia?: (constraints: MediaStreamConstraints, success: (stream: MediaStream) => void, error: (err: Error) => void) => void;
      msGetUserMedia?: (constraints: MediaStreamConstraints, success: (stream: MediaStream) => void, error: (err: Error) => void) => void;
    };
    const legacy = n.getUserMedia || n.webkitGetUserMedia || n.mozGetUserMedia || n.msGetUserMedia;
    if (legacy) {
      return await new Promise<MediaStream>((resolve, reject) =>
        legacy.call(n, constraints, resolve, reject)
      );
    }
    const hint = !window.isSecureContext ? "Open over HTTPS (or localhost)." : "Browser too old for getUserMedia.";
    throw new Error(`Camera/mic not available. ${hint}`);
  }

  async function publish(sig: Omit<Signal, "roomId" | "ts">) {
    await fetch(`/api/rooms/${roomId}/signal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...sig, roomId, ts: Date.now() }),
    });
  }

  function isClosed(pc: RTCPeerConnection | null) {
    return !pc || pc.signalingState === "closed" || pc.connectionState === "closed";
  }
  
  // Always returns a concrete PC (never null)
  function getOrCreatePC(): RTCPeerConnection {
    let pc = pcRef.current;
    if (!pc || isClosed(pc)) {
      // best-effort cleanup
      try { pc?.getTransceivers().forEach(t => t.stop?.()); } catch {}
      try { pc?.getSenders().forEach(s => s.replaceTrack(null)); } catch {}
      try { pc?.close(); } catch {}
  
      pc = new RTCPeerConnection({ iceServers });

      // Init remote stream once per PC and bind to <video>
      if (!remoteStreamRef.current) remoteStreamRef.current = new MediaStream();
      if (remoteVideoRef.current && remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
        // try to start playback (mobile browsers sometimes need this)
        remoteVideoRef.current.play?.().catch(() => {});
      }

      pcRef.current = pc;
      console.log("[pc] created");
  
      // handlers
      pc.onicecandidate = (e) => {
        if (e.candidate && remotePeerId) {
          publish({ type: "candidate", from: peerId, to: remotePeerId, payload: { candidate: e.candidate.toJSON() } });
        }
      };

      pc.ontrack = (e: RTCTrackEvent) => {
        console.log("[pc] ontrack kind=", e.track.kind, "streams=", e.streams.length, "track id:", e.track.id);
        // Always add the incoming track to our synthetic remote stream
        if (remoteStreamRef.current) {
          const existingTrack = remoteStreamRef.current.getTracks().find(t => t.id === e.track.id);
          if (!existingTrack) {
            remoteStreamRef.current.addTrack(e.track);
            console.log("[pc] added remote track, total tracks:", remoteStreamRef.current.getTracks().length);
          } else {
            console.log("[pc] track already exists in stream");
          }
        }
        if (e.track.kind === "video") setRemoteHasVideo(true);
        if (remoteVideoRef.current) {
          // ensure video element is bound and playing
          if (remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
            remoteVideoRef.current.srcObject = remoteStreamRef.current!;
            console.log("[pc] remote video srcObject updated");
          }
          remoteVideoRef.current.play?.().catch((err) => console.error("[pc] remote video play failed:", err));
        }
      };

      pc.onconnectionstatechange = () => {
        if (!pc) return;
        console.log("[pc] state", pc.connectionState);
        const isConnected = pc.connectionState === "connected";
        setConnected(isConnected);
        
        // Track if we were ever connected
        if (isConnected) {
          wasConnectedRef.current = true;
          setDisconnected(false);
          // Start call timer
          if (!callStartTimeRef.current) {
            callStartTimeRef.current = Date.now();
          }
        }
        
        // Only show disconnection if we were previously connected
        if (wasConnectedRef.current && 
            (pc.connectionState === "disconnected" || 
             pc.connectionState === "failed" || 
             pc.connectionState === "closed")) {
          setDisconnected(true);
          setRemoteHasVideo(false);
          // Don't clear remotePeerId here - only clear on explicit "leave" signal
        }
      };
    }
    return pc;
  }
  
  // Serialize concurrent callers and ALWAYS resolve to RTCPeerConnection
  async function ensurePC(): Promise<RTCPeerConnection> {
    if (ensuringRef.current) return ensuringRef.current;
  
    const task: Promise<RTCPeerConnection> = (async () => {
      const pc = getOrCreatePC();
  
      // Lock m-line order: ensure exactly one audio + one video transceiver
      let audioT = pc.getTransceivers().find(t => t.receiver.track?.kind === "audio");
      let videoT = pc.getTransceivers().find(t => t.receiver.track?.kind === "video");
      if (!audioT) audioT = pc.addTransceiver("audio", { direction: "sendrecv" });
      if (!videoT) videoT = pc.addTransceiver("video", { direction: "sendrecv" });
  
      // Bind local media
      if (!localStreamRef.current) {
        const stream = await getLocalStream();
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        const tracks: MediaStreamTrack[] = stream.getTracks();
        console.log("[local] tracks", tracks.map(t => t.kind));
      }
      const at = localStreamRef.current!.getAudioTracks()[0] ?? null;
      const vt = localStreamRef.current!.getVideoTracks()[0] ?? null;
  
      // Tolerant replace (don't throw if a race closed the PC mid-await)
      if (!isClosed(pc)) await audioT.sender.replaceTrack(at).catch(() => {});
      if (!isClosed(pc)) await videoT.sender.replaceTrack(vt).catch(() => {});
  
      // If it closed mid-way, return a fresh instance (still satisfies the type)
      return isClosed(pc) ? getOrCreatePC() : pc;
    })();
  
    ensuringRef.current = task;
    try {
      const result = await task;  // <- Promise<RTCPeerConnection>
      return result;
    } finally {
      ensuringRef.current = null;
    }
  }
  
  async function startCall() {
    setStarted(true);
    const pc = await ensurePC();
    // Manually trigger an initial offer (you can also rely on onnegotiationneeded)
    try {
      makingOfferRef.current = true;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await publish({ type: "offer", from: peerId, to: null, payload: { sdp: pc.localDescription! } });
    } catch (e) {
      console.error("[startCall] failed", e);
    } finally {
      makingOfferRef.current = false;
    }
  }

  useEffect(() => {
    if (!peerId) return; // Wait until peerId is set
    
    // Capture ref values for cleanup
    const remoteVideo = remoteVideoRef.current;
    
    const ev = new EventSource(`/api/rooms/${roomId}/events`);
    ev.onopen = () => console.log("[sse] open");
    ev.onerror = (e) => console.warn("[sse] error", e);
    ev.addEventListener("hello", () => {
      console.log("[sse] hello");
      publish({ type: "join", from: peerId, to: null, payload: {} });
    });
    ev.onmessage = async (m: MessageEvent<string>) => {
      if (!m.data) return;
      const sig: Signal = JSON.parse(m.data);
      if (sig.from === peerId) return; // ignore our own

      if (!remotePeerIdRef.current && sig.from) {
        remotePeerIdRef.current = sig.from;
        setRemotePeerId(sig.from);
        computePolite(sig.from);
        console.log("[sig] remote set", sig.from, "polite:", isPoliteRef.current);
        
        // If we receive a join signal, respond with our own join so they know we're here
        if (sig.type === "join") {
          console.log("[sig] responding to join");
          publish({ type: "join", from: peerId, to: null, payload: {} });
        }
      }
      
      // Only process offer/answer/candidate signals, ignore join/leave here
      if (sig.type === "join" || sig.type === "leave") {
        if (sig.type === "leave") {
          console.log("[sig] peer left");
          if (wasConnectedRef.current || started) {
            setDisconnected(true);
          }
          setRemoteStarted(false);
          setRemoteHasVideo(false);
          // Clear remote peer after showing disconnection message
          setTimeout(() => {
            setRemotePeerId(null);
            remotePeerIdRef.current = null;
            wasConnectedRef.current = false;
          }, 3000);
        }
        return; // Don't create PC for join/leave signals
      }
      
      if (sig.to && sig.to !== peerId) return; // addressed to someone else

      try {
        if (sig.type === "offer") {
          const pc = await ensurePC();
          // Remote peer has started the call
          setRemoteStarted(true);
          const offer = sig.payload.sdp;
          const offerCollision = makingOfferRef.current || pc.signalingState !== "stable";
          const polite = isPoliteRef.current;

          ignoreOfferRef.current = !polite && offerCollision;
          if (ignoreOfferRef.current) {
            return;
          }
          if (offerCollision) {
            await pc.setLocalDescription({ type: "rollback" });
          }

          await pc.setRemoteDescription(offer);
          // apply any queued candidates
          if (pendingCandidatesRef.current.length) {
            for (const c of pendingCandidatesRef.current) {
              await pc.addIceCandidate(c).catch((e) => console.warn("[ice] add queued failed", e));
            }
            pendingCandidatesRef.current = [];
          }

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await publish({ type: "answer", from: peerId, to: sig.from, payload: { sdp: pc.localDescription! } });
        } else if (sig.type === "answer") {
          const pc = await ensurePC();
          if (pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(sig.payload.sdp);
            // apply queued candidates
            if (pendingCandidatesRef.current.length) {
              for (const c of pendingCandidatesRef.current) {
                await pc.addIceCandidate(c).catch((e) => console.warn("[ice] add queued failed", e));
              }
              pendingCandidatesRef.current = [];
            }
            console.log("[sig] answer applied");
          } else {
            console.warn("[sig] unexpected answer at state", pc.signalingState);
          }
        } else if (sig.type === "candidate" && sig.payload?.candidate) {
          const pc = await ensurePC();
          const cand = sig.payload.candidate;
          if (pc.remoteDescription) {
            await pc.addIceCandidate(cand).catch((e) => console.warn("[ice] add failed", e));
          } else {
            // queue until we have a remote description
            pendingCandidatesRef.current.push(cand);
          }
        }
      } catch (err) {
        console.error("[sig] handling error", err);
      }
    };

    return () => {
      unmountedRef.current = true;
      ev.close();
      publish({ type: "leave", from: peerId, to: null, payload: {} });
    
      // tear down PC safely
      const pc = pcRef.current;
      try { pc?.getSenders()?.forEach(s => s.replaceTrack(null)); } catch {}
      try { pc?.getTransceivers()?.forEach(t => t.stop?.()); } catch {}
      try { pc?.close(); } catch {}
      pcRef.current = null;
    
      // stop blur processor
      if (blurProcessorRef.current) {
        blurProcessorRef.current.stop();
        blurProcessorRef.current = null;
      }
    
      // stop local media
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      localStreamRef.current = null;
      originalStreamRef.current?.getTracks().forEach(t => t.stop());
      originalStreamRef.current = null;

      remoteStreamRef.current?.getTracks().forEach(t => t.stop());
      remoteStreamRef.current = null;
      if (remoteVideo) remoteVideo.srcObject = null;
    };
    
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, peerId]);

  if (!mounted) return null

  // inside RoomClient component
  return (
    <div className="relative w-screen h-screen overflow-hidden bg-gradient-to-br from-gray-900 to-gray-800">
      {/* Remote video: full screen, keep aspect ratio */}
      <video
        ref={remoteVideoRef}
        autoPlay
        playsInline
        muted={false}
        className="absolute inset-0 h-full w-full object-contain bg-gray-900"
      />

      {/* Placeholder before the call starts */}
      {!started && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-gradient-to-br from-purple-900/50 to-blue-900/50 backdrop-blur-sm">
          <div className="max-w-md w-full mx-4 bg-white dark:bg-gray-800 rounded-lg shadow-xl p-8 space-y-6 text-center">
            <div className="space-y-2">
              <h2 className="text-3xl font-bold text-gray-900 dark:text-white">
                Ready to Connect
              </h2>
              <p className="text-gray-600 dark:text-gray-400">
                Room: <span className="font-mono font-semibold">{roomId}</span>
              </p>
              {peerId && (
                <div className="pt-2">
                  <p className="text-xs text-gray-500 dark:text-gray-400">Your ID:</p>
                  <p className="text-xl" title={peerId.slice(0, 8)}>
                    {peerIdToEmoji(peerId)}
                  </p>
                </div>
              )}
            </div>
            {remoteStarted && !started && (
              <div className="bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
                <p className="text-blue-700 dark:text-blue-300 font-medium">
                  🎥 Remote peer has started the call and is waiting for you!
                </p>
              </div>
            )}
            <button
              onClick={startCall}
              disabled={!remotePeerId || started}
              className="w-full bg-purple-600 hover:bg-purple-700 disabled:bg-purple-400 disabled:cursor-not-allowed text-white font-medium py-3 px-4 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-2 shadow-lg"
            >
              {started && !connected ? 'Connecting...' : !remotePeerId ? 'Waiting for peer...' : remoteStarted ? 'Join Call' : 'Start Call'}
            </button>
            {remotePeerId ? (
              <div className="text-center space-y-1">
                <p className="text-sm text-green-600 dark:text-green-400 font-medium">
                  ✓ Peer detected
                </p>
                <p className="text-2xl" title={remotePeerId.slice(0, 8)}>
                  {peerIdToEmoji(remotePeerId)}
                </p>
              </div>
            ) : (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Waiting for another participant to join...
              </p>
            )}
          </div>
        </div>
      )}

      {/* Waiting for remote peer to join overlay */}
      {started && !remoteHasVideo && remotePeerId && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-gradient-to-br from-purple-900/50 to-blue-900/50 backdrop-blur-sm">
          <div className="max-w-md w-full mx-4 bg-white dark:bg-gray-800 rounded-lg shadow-xl p-8 space-y-6 text-center">
            <div className="space-y-2">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                Call Started
              </h2>
              <div className="bg-purple-50 dark:bg-purple-900/30 border border-purple-200 dark:border-purple-800 rounded-lg p-4">
                <p className="text-purple-700 dark:text-purple-300 font-medium">
                  ⏳ Waiting for remote peer to join the call...
                </p>
              </div>
              {remotePeerId && (
                <div className="pt-2">
                  <p className="text-xs text-gray-500 dark:text-gray-400">Remote peer ID:</p>
                  <p className="text-2xl" title={remotePeerId.slice(0, 8)}>
                    {peerIdToEmoji(remotePeerId)}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Local preview overlay (bottom-right) */}
      <video
        ref={localVideoRef}
        autoPlay
        muted
        playsInline
        style={{ 
          aspectRatio: localAspectRatio.toString(),
          minWidth: '120px',
          maxWidth: '15vw'
        }}
        className="absolute right-4 bottom-4 z-30 w-[12vw] rounded-lg bg-gray-900 object-contain ring-2 ring-purple-500/30 shadow-2xl"
      />

      {/* Status HUD (top-left) */}
      {connected && (
        <div className="absolute left-4 top-4 z-40 rounded-lg bg-gray-900/80 backdrop-blur-sm px-4 py-2 text-sm text-white shadow-lg ring-1 ring-white/10">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
            {callDuration > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400">Call Duration:</span>
                <span className="text-gray-200 font-medium">
                  {Math.floor(callDuration / 60)}:{(callDuration % 60).toString().padStart(2, '0')}
                </span>
              </div>
            )}
            
            {networkQuality !== 'unknown' && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400">Network Quality:</span>
                <div className="flex items-center gap-2">
                  <span className={`text-xs ${
                    networkQuality === 'excellent' ? 'text-green-400' : 
                    networkQuality === 'good' ? 'text-yellow-400' : 
                    'text-red-400'
                  }`}>
                    {networkQuality === 'excellent' ? '●●●' : 
                    networkQuality === 'good' ? '●●○' : 
                    '●○○'}
                  </span>
                  <span className="text-gray-200 text-xs">
                    {latency}ms
                  </span>
                  {packetLoss > 0 && (
                    <span className={`text-xs ${packetLoss < 1 ? 'text-yellow-400' : 'text-red-400'}`}>
                      {packetLoss}%
                    </span>
                  )}
                </div>
              </div>
            )}
            
            {peerId && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400">You:</span>
                <span className="text-blue-300" title={peerId.slice(0, 8)}>
                  {peerIdToEmoji(peerId)}
                </span>
              </div>
            )}
            
            {remotePeerId && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400">Peer:</span>
                <span className="text-gray-300" title={remotePeerId.slice(0, 8)}>
                  {peerIdToEmoji(remotePeerId)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Blur toggle (top-right) */}
      <div className="absolute right-4 top-4 z-40">
        <label className="flex items-center gap-2 px-3 py-2 bg-gray-900/80 backdrop-blur-sm rounded-lg cursor-pointer hover:bg-gray-800/90 transition-colors ring-1 ring-white/10 shadow-lg">
          <input
            type="checkbox"
            checked={blurEnabled}
            onChange={(e) => setBlurEnabled(e.target.checked)}
            className="w-4 h-4 rounded border-gray-600 text-purple-600 focus:ring-purple-500 focus:ring-offset-0"
          />
          <span className="text-xs text-white font-medium">Blur Background</span>
        </label>
      </div>

      {/* Disconnection Message */}
      {disconnected && started && (
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 z-50 flex justify-center px-4">
          <div className="max-w-md w-full bg-red-600 rounded-lg shadow-2xl p-6 text-center">
            <div className="flex flex-col items-center gap-3">
              <svg className="w-12 h-12 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636a9 9 0 010 12.728m0 0l-2.829-2.829m2.829 2.829L21 21M15.536 8.464a5 5 0 010 7.072m0 0l-2.829-2.829m-4.243 2.829a4.978 4.978 0 01-1.414-2.83m-1.414 5.658a9 9 0 01-2.167-9.238m7.824 2.167a1 1 0 111.414 1.414m-1.414-1.414L3 3m8.293 8.293l1.414 1.414" />
              </svg>
              <div>
                <h3 className="text-xl font-bold text-white mb-1">
                  Peer Disconnected
                </h3>
                <p className="text-red-100">
                  The other participant has left the call
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
