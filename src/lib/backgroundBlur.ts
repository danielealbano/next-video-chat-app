import { ImageSegmenter, FilesetResolver } from '@mediapipe/tasks-vision';

let visionLibrary: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;
let isInitializingLibrary = false;

async function getVisionLibrary() {
  if (visionLibrary) return visionLibrary;
  
  if (isInitializingLibrary) {
    while (isInitializingLibrary) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return visionLibrary!;
  }

  isInitializingLibrary = true;
  
  try {
    visionLibrary = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
    );
    return visionLibrary;
  } finally {
    isInitializingLibrary = false;
  }
}

function makeGaussKernel(sigma: number): Float32Array {
  const GAUSSKERN = 6.0;
  const dim = Math.max(3, Math.floor(GAUSSKERN * sigma));
  const sqrtSigmaPi2 = Math.sqrt(Math.PI * 2.0) * sigma;
  const s2 = 2.0 * sigma * sigma;
  
  // Ensure odd number for symmetric kernel
  const size = dim % 2 === 1 ? dim : dim - 1;
  const kernel = new Float32Array(size);
  const half = Math.floor(size / 2);
  
  let sum = 0.0;
  for (let j = 0, i = -half; j < kernel.length; i++, j++) {
    kernel[j] = Math.exp(-(i * i) / s2) / sqrtSigmaPi2;
    sum += kernel[j];
  }
  
  // Normalize to prevent darkening/brightening
  for (let i = 0; i < kernel.length; i++) {
    kernel[i] /= sum;
  }
  
  return kernel;
}

export class BackgroundBlurProcessor {
  private videoElement: HTMLVideoElement | null = null;
  private outputCanvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private isProcessing = false;
  private animationFrame: number | null = null;
  private segmenter: ImageSegmenter | null = null;
  private startTimeMs = 0;
  private lastProcessTime = 0;
  private readonly TARGET_FPS = 60;
  private readonly frameInterval = 1000 / this.TARGET_FPS;
  
  // Debug counters
  private frameCount = 0;
  private lastStatsTime = 0;
  private maskUpdateCounter = 0;
  
  private blurProgram: WebGLProgram | null = null;
  private videoTexture: WebGLTexture | null = null;
  private maskTexture: WebGLTexture | null = null;
  private tempTexture: WebGLTexture | null = null;
  private positionBuffer: WebGLBuffer | null = null;
  private flippedPositionBuffer: WebGLBuffer | null = null;
  private texCoordBuffer: WebGLBuffer | null = null;
  private framebuffer: WebGLFramebuffer | null = null;
  private gaussianKernel: Float32Array;
  
  // Cached uniform/attribute locations for performance
  private uniformLocations: {
    u_image: WebGLUniformLocation | null;
    u_mask: WebGLUniformLocation | null;
    u_textureSize: WebGLUniformLocation | null;
    u_direction: WebGLUniformLocation | null;
    u_kernel: WebGLUniformLocation | null;
  } | null = null;
  private attributeLocations: {
    a_position: number;
    a_texCoord: number;
  } | null = null;

  constructor() {
    this.outputCanvas = document.createElement('canvas');
    this.gl = this.outputCanvas.getContext('webgl', { 
      premultipliedAlpha: false,
      alpha: false 
    });
    
    if (!this.gl) {
      throw new Error('WebGL not supported');
    }
    
    // Calculate Gaussian kernel (sigma = 15 for strong blur)
    this.gaussianKernel = makeGaussKernel(15.0);
    
    this.initWebGL();
  }

  private initWebGL() {
    const gl = this.gl!;
    
    const vertexShaderSource = `
      attribute vec2 a_position;
      attribute vec2 a_texCoord;
      varying vec2 v_texCoord;
      
      void main() {
        gl_Position = vec4(a_position, 0.0, 1.0);
        v_texCoord = a_texCoord;
      }
    `;
    
    // Separable Gaussian blur shader with mask
    const kernelSize = this.gaussianKernel.length;
    const blurShaderSource = `
      #define KERNEL_SIZE ${kernelSize}
      precision mediump float;
      varying vec2 v_texCoord;
      uniform sampler2D u_image;
      uniform sampler2D u_mask;
      uniform vec2 u_textureSize;
      uniform int u_direction;
      uniform float u_kernel[KERNEL_SIZE];
      
      void main() {
        float mask = texture2D(u_mask, v_texCoord).r;
        
        // mask > 0.1 = background (blur), mask <= 0.1 = person (keep sharp)
        if (mask > 0.1) {
          vec2 onePixel = ((u_direction == 0) ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) / u_textureSize;
          vec4 meanColor = vec4(0.0);
          int ms = KERNEL_SIZE / 2;
          
          for (int i = 0; i < KERNEL_SIZE; i++) {
            meanColor += texture2D(u_image, v_texCoord + onePixel * float(i - ms)) * u_kernel[i];
          }
          
          gl_FragColor = meanColor;
        } else {
          // Keep person sharp
          gl_FragColor = texture2D(u_image, v_texCoord);
        }
      }
    `;
    
    const vertexShader = this.compileShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
    const blurFragment = this.compileShader(gl, gl.FRAGMENT_SHADER, blurShaderSource);
    
    // Blur program
    this.blurProgram = gl.createProgram()!;
    gl.attachShader(this.blurProgram, vertexShader);
    gl.attachShader(this.blurProgram, blurFragment);
    gl.linkProgram(this.blurProgram);
    
    if (!gl.getProgramParameter(this.blurProgram, gl.LINK_STATUS)) {
      throw new Error('Blur program link failed: ' + gl.getProgramInfoLog(this.blurProgram));
    }
    
    // Buffers
    this.positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1, 1, 1,
    ]), gl.STATIC_DRAW);
    
    // Flipped position buffer for final output (flips Y to correct orientation)
    this.flippedPositionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flippedPositionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, 1, 1, 1, -1, -1, 1, -1,
    ]), gl.STATIC_DRAW);
    
    this.texCoordBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.texCoordBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      0, 0, 1, 0, 0, 1, 1, 1,
    ]), gl.STATIC_DRAW);
    
    // Textures - setup once with parameters
    this.videoTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.videoTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    
    this.maskTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.maskTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    
    this.tempTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tempTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    
    // Framebuffer
    this.framebuffer = gl.createFramebuffer();
    
    // Cache uniform and attribute locations for performance
    this.uniformLocations = {
      u_image: gl.getUniformLocation(this.blurProgram, 'u_image'),
      u_mask: gl.getUniformLocation(this.blurProgram, 'u_mask'),
      u_textureSize: gl.getUniformLocation(this.blurProgram, 'u_textureSize'),
      u_direction: gl.getUniformLocation(this.blurProgram, 'u_direction'),
      u_kernel: gl.getUniformLocation(this.blurProgram, 'u_kernel'),
    };
    this.attributeLocations = {
      a_position: gl.getAttribLocation(this.blurProgram, 'a_position'),
      a_texCoord: gl.getAttribLocation(this.blurProgram, 'a_texCoord'),
    };
  }
  
  private compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error('Shader compilation failed: ' + info);
    }
    
    return shader;
  }

  async start(videoElement: HTMLVideoElement): Promise<MediaStream> {
    this.videoElement = videoElement;
    
    const vision = await getVisionLibrary();
    this.segmenter = await ImageSegmenter.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
        delegate: "GPU"
      },
      outputCategoryMask: true,
      outputConfidenceMasks: false,
      runningMode: 'VIDEO'
    });

    this.videoElement.play();

    const width = videoElement.videoWidth || 640;
    const height = videoElement.videoHeight || 480;
    this.outputCanvas.width = width;
    this.outputCanvas.height = height;
    
    if (this.gl) {
      this.gl.viewport(0, 0, width, height);
      
      // Setup temp texture
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.tempTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }

    this.isProcessing = true;
    this.startTimeMs = performance.now();
    this.lastProcessTime = 0;
    this.lastStatsTime = performance.now();
    this.frameCount = 0;
    
    this.processFrame();
    
    // Capture stream at 60 FPS
    const stream = this.outputCanvas.captureStream(60);
    return stream;
  }
  
  private processFrame = async () => {
    if (!this.isProcessing || !this.videoElement || !this.segmenter) return;

    const now = performance.now();
    const elapsed = now - this.lastProcessTime;

    // Rate limit to 60 FPS
    if (elapsed >= this.frameInterval) {
      this.lastProcessTime = now - (elapsed % this.frameInterval);

      try {
        const timestampMs = performance.now() - this.startTimeMs;
        const result = this.segmenter.segmentForVideo(this.videoElement, timestampMs);

        if (result && result.categoryMask) {
          this.renderWithWebGL(result.categoryMask);
          result.categoryMask.close();
          this.frameCount++;
        }
      } catch (err) {
        console.error('[blur] segmentation error:', err);
      }
    }

    // Log stats every second
    const statsElapsed = now - this.lastStatsTime;
    if (statsElapsed >= 1000) {
      const actualFps = (this.frameCount / statsElapsed) * 1000;
      const width = this.outputCanvas.width;
      const height = this.outputCanvas.height;
      console.log(`[blur] FPS: ${actualFps.toFixed(1)} | Resolution: ${width}x${height}`);
      this.frameCount = 0;
      this.lastStatsTime = now;
    }

    // Use setTimeout instead of requestAnimationFrame for tighter loop
    this.animationFrame = setTimeout(this.processFrame, 0) as unknown as number;
  };

  private renderWithWebGL(categoryMask: { getAsUint8Array(): Uint8Array; width: number; height: number }) {
    if (!this.gl || !this.videoElement || !this.blurProgram || !this.uniformLocations) return;
    
    const gl = this.gl;
    const width = this.outputCanvas.width;
    const height = this.outputCanvas.height;
    const uniforms = this.uniformLocations;
    
    // Update video texture (TEXTURE0)
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.videoElement);
    
    // Update mask texture (TEXTURE1) every 2 frames to improve performance
    // Mask doesn't need to be updated as frequently as video
    this.maskUpdateCounter++;
    if (this.maskUpdateCounter >= 7) {
      this.maskUpdateCounter = 0;
      
      const mask = categoryMask.getAsUint8Array();
      const maskWidth = categoryMask.width;
      const maskHeight = categoryMask.height;
      
      // Log mask resolution for debugging (only once)
      if (this.frameCount === 1) {
        console.log(`[blur] Mask resolution: ${maskWidth}x${maskHeight} (${mask.length} bytes)`);
      }
      
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, maskWidth, maskHeight, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, mask);
    }
    
    // Set program and uniforms once
    gl.useProgram(this.blurProgram);
    gl.uniform1i(uniforms.u_image, 0);
    gl.uniform1i(uniforms.u_mask, 1);
    gl.uniform2f(uniforms.u_textureSize, width, height);
    gl.uniform1fv(uniforms.u_kernel, this.gaussianKernel);
    
    // PASS 1: Horizontal blur to temp texture
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tempTexture, 0);
    
    gl.uniform1i(uniforms.u_direction, 0); // horizontal
    this.setAttributes(false);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    
    // PASS 2: Vertical blur directly to screen (with flip to correct orientation)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tempTexture);
    
    gl.uniform1i(uniforms.u_direction, 1); // vertical
    this.setAttributes(true); // Use flipped position buffer
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  
  private setAttributes(useFlippedPosition = false) {
    if (!this.gl || !this.attributeLocations) return;
    
    const gl = this.gl;
    const attrs = this.attributeLocations;
    
    gl.bindBuffer(gl.ARRAY_BUFFER, useFlippedPosition ? this.flippedPositionBuffer : this.positionBuffer);
    gl.enableVertexAttribArray(attrs.a_position);
    gl.vertexAttribPointer(attrs.a_position, 2, gl.FLOAT, false, 0, 0);
    
    gl.bindBuffer(gl.ARRAY_BUFFER, this.texCoordBuffer);
    gl.enableVertexAttribArray(attrs.a_texCoord);
    gl.vertexAttribPointer(attrs.a_texCoord, 2, gl.FLOAT, false, 0, 0);
  }

  stop() {
    this.isProcessing = false;
    if (this.animationFrame !== null) {
      clearTimeout(this.animationFrame);
      this.animationFrame = null;
    }
    
    if (this.segmenter) {
      try {
        this.segmenter.close();
      } catch (err) {
        console.warn('[blur] failed to close segmenter:', err);
      }
      this.segmenter = null;
    }
    
    if (this.gl) {
      if (this.videoTexture) this.gl.deleteTexture(this.videoTexture);
      if (this.maskTexture) this.gl.deleteTexture(this.maskTexture);
      if (this.tempTexture) this.gl.deleteTexture(this.tempTexture);
      if (this.positionBuffer) this.gl.deleteBuffer(this.positionBuffer);
      if (this.flippedPositionBuffer) this.gl.deleteBuffer(this.flippedPositionBuffer);
      if (this.texCoordBuffer) this.gl.deleteBuffer(this.texCoordBuffer);
      if (this.blurProgram) this.gl.deleteProgram(this.blurProgram);
      if (this.framebuffer) this.gl.deleteFramebuffer(this.framebuffer);
    }
    
    // Remove debug canvas
    if (this.outputCanvas.parentNode) {
      this.outputCanvas.parentNode.removeChild(this.outputCanvas);
    }
    
    this.videoElement = null;
  }
}
