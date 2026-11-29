package io.github.kenjiiida_commits.mandelbrot_drift

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * アプリから送られてくる1コマずつの画像（RGBA）と、ループする音（PCM）を、
 * H.264（映像）と AAC（音）の MP4 動画にして、ギャラリーに直接書き出す。
 */
class VideoRecorder(private val context: Context) {
    companion object {
        /** この機種の動画変換器が扱える大きさに直す（扱えないときは少しずつ小さくする） */
        fun fitSize(w0: Int, h0: Int): IntArray {
            val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            try {
                val caps = codec.codecInfo.getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC).videoCapabilities
                var w = w0
                var h = h0
                var scale = 1.0
                var tries = 0
                while (!caps.isSizeSupported(w, h) && tries < 30) {
                    scale *= 0.92
                    w = maxOf(16, (w0 * scale).toInt() / 16 * 16)
                    h = maxOf(16, (h0 * scale).toInt() / 16 * 16)
                    tries++
                }
                return intArrayOf(w, h)
            } finally {
                codec.release()
            }
        }
    }

    private var video: MediaCodec? = null
    private var audio: MediaCodec? = null
    private var muxer: MediaMuxer? = null
    private var videoTrack = -1
    private var audioTrack = -1
    private var started = false
    private var width = 0
    private var height = 0
    private var fps = 30
    private var frameIndex = 0L
    // 音：ループする音と、全体の長さ（音の数）
    private var loop: ShortArray? = null
    private var pcmPos = 0L
    private var pcmTotal = 0L
    private var fadeLen = 1L
    private var sampleRate = 44100
    private val pending = ArrayList<Triple<Boolean, ByteBuffer, MediaCodec.BufferInfo>>()
    private val info = MediaCodec.BufferInfo()
    // 書き出し先
    private var outUri: Uri? = null
    private var outPfd: ParcelFileDescriptor? = null
    private var outFile: File? = null
    private var outLabel = ""
    private var savedUri: Uri? = null

    fun start(w: Int, h: Int, fps: Int, bitrate: Int, pcmLoop: ByteArray?, sampleRate: Int, audioSeconds: Double, name: String) {
        width = w
        height = h
        this.fps = fps
        frameIndex = 0
        openOutput(name)

        val vf = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h)
        vf.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
        vf.setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
        vf.setInteger(MediaFormat.KEY_FRAME_RATE, fps)
        vf.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
        val v = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
        v.configure(vf, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        v.start()
        video = v

        if (pcmLoop != null && pcmLoop.isNotEmpty()) {
            val sb = ByteBuffer.wrap(pcmLoop).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
            val arr = ShortArray(sb.remaining())
            sb.get(arr)
            loop = arr
            pcmPos = 0
            this.sampleRate = sampleRate
            pcmTotal = (audioSeconds * sampleRate).toLong()
            fadeLen = maxOf(1L, (0.8 * sampleRate).toLong())
            val af = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, sampleRate, 1)
            af.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
            af.setInteger(MediaFormat.KEY_BIT_RATE, 160000)
            af.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384)
            val a = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
            a.configure(af, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            a.start()
            audio = a
        }
    }

    /** 書き出し先を作る：Android 10以降はギャラリー（Movies/MandelbrotDrift）に直接書く */
    private fun openOutput(name: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues()
            values.put(MediaStore.Video.Media.DISPLAY_NAME, name)
            values.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
            values.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/MandelbrotDrift")
            values.put(MediaStore.Video.Media.IS_PENDING, 1)
            val uri = context.contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("ギャラリーに保存できませんでした")
            val pfd = context.contentResolver.openFileDescriptor(uri, "rw")
                ?: throw IllegalStateException("ギャラリーに書き込めませんでした")
            outUri = uri
            outPfd = pfd
            outLabel = "Movies/MandelbrotDrift/$name"
            muxer = MediaMuxer(pfd.fileDescriptor, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        } else {
            val dir = File(context.getExternalFilesDir(Environment.DIRECTORY_MOVIES), "MandelbrotDrift")
            dir.mkdirs()
            val f = File(dir, name)
            outFile = f
            outLabel = f.absolutePath
            muxer = MediaMuxer(f.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        }
    }

    /** 1コマ分の画像（幅×高さ×4バイトのRGBA）を動画に加える */
    fun encodeFrame(rgba: ByteArray) {
        val v = video ?: return
        var idx = v.dequeueInputBuffer(10_000)
        var tries = 0
        while (idx < 0 && tries < 500) {
            drain(v, true, false)
            idx = v.dequeueInputBuffer(10_000)
            tries++
        }
        if (idx < 0) throw IllegalStateException("動画の変換が止まりました")
        val image = v.getInputImage(idx) ?: throw IllegalStateException("画像の入れ物を取れませんでした")
        fillYuv(image, rgba)
        val pts = frameIndex * 1_000_000L / fps
        v.queueInputBuffer(idx, 0, width * height * 3 / 2, pts, 0)
        frameIndex++
        drain(v, true, false)
        feedAudio(pts, false)
    }

    /** RGBA を、動画の形式（YUV420：明るさ1枚＋色の差2枚）に変える */
    private fun fillYuv(image: Image, rgba: ByteArray) {
        val w = width
        val h = height
        val yPlane = image.planes[0]
        val uPlane = image.planes[1]
        val vPlane = image.planes[2]
        val yBuf = yPlane.buffer
        val uBuf = uPlane.buffer
        val vBuf = vPlane.buffer
        val yRow = yPlane.rowStride
        val yPix = yPlane.pixelStride
        val uRow = uPlane.rowStride
        val uPix = uPlane.pixelStride
        val vRow = vPlane.rowStride
        val vPix = vPlane.pixelStride
        for (y in 0 until h) {
            var i = y * w * 4
            val yo = y * yRow
            val evenRow = (y and 1) == 0
            for (x in 0 until w) {
                val r = rgba[i].toInt() and 0xFF
                val g = rgba[i + 1].toInt() and 0xFF
                val b = rgba[i + 2].toInt() and 0xFF
                yBuf.put(yo + x * yPix, (((66 * r + 129 * g + 25 * b + 128) shr 8) + 16).toByte())
                if (evenRow && (x and 1) == 0) {
                    val cu = ((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128
                    val cv = ((112 * r - 94 * g - 18 * b + 128) shr 8) + 128
                    uBuf.put((y / 2) * uRow + (x / 2) * uPix, cu.toByte())
                    vBuf.put((y / 2) * vRow + (x / 2) * vPix, cv.toByte())
                }
                i += 4
            }
        }
    }

    /** k 番目の音：ループをつなげ、始めと終わりだけなめらかに大きく・小さくする */
    private fun sampleAt(k: Long, data: ShortArray): Short {
        var v = data[(k % data.size).toInt()].toDouble()
        if (k < fadeLen) v *= k.toDouble() / fadeLen
        val left = pcmTotal - k
        if (left < fadeLen) v *= maxOf(0L, left).toDouble() / fadeLen
        return v.toInt().toShort()
    }

    /** 映像の時刻 ptsUs までの音を、音の変換器に入れる */
    private fun feedAudio(ptsUs: Long, endOfStream: Boolean) {
        val a = audio ?: return
        val data = loop ?: return
        val target = if (endOfStream) pcmTotal else minOf(pcmTotal, ptsUs * sampleRate / 1_000_000L)
        var tries = 0
        while (pcmPos < target && tries < 2000) {
            val idx = a.dequeueInputBuffer(10_000)
            if (idx < 0) {
                drain(a, false, false)
                tries++
                continue
            }
            val buf = a.getInputBuffer(idx) ?: continue
            buf.clear()
            buf.order(ByteOrder.LITTLE_ENDIAN)
            val n = minOf(target - pcmPos, (buf.remaining() / 2).toLong()).toInt()
            for (k in 0 until n) buf.putShort(sampleAt(pcmPos + k, data))
            a.queueInputBuffer(idx, 0, n * 2, pcmPos * 1_000_000L / sampleRate, 0)
            pcmPos += n
            drain(a, false, false)
        }
        if (endOfStream) {
            var idx = a.dequeueInputBuffer(10_000)
            var t = 0
            while (idx < 0 && t < 200) {
                drain(a, false, false)
                idx = a.dequeueInputBuffer(10_000)
                t++
            }
            if (idx >= 0) {
                a.queueInputBuffer(idx, 0, 0, pcmPos * 1_000_000L / sampleRate, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            }
        }
    }

    /** 変換し終わったデータを取り出して、MP4 ファイルに書く */
    private fun drain(codec: MediaCodec, isVideo: Boolean, endOfStream: Boolean) {
        var waits = 0
        while (true) {
            val idx = codec.dequeueOutputBuffer(info, if (endOfStream) 10_000 else 0)
            if (idx == MediaCodec.INFO_TRY_AGAIN_LATER) {
                if (!endOfStream || waits > 300) return
                waits++
            } else if (idx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                val t = muxer!!.addTrack(codec.outputFormat)
                if (isVideo) videoTrack = t else audioTrack = t
                tryStart()
            } else if (idx >= 0) {
                val buf = codec.getOutputBuffer(idx)
                if ((info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) info.size = 0
                if (buf != null && info.size > 0) {
                    buf.position(info.offset)
                    buf.limit(info.offset + info.size)
                    if (started) {
                        muxer!!.writeSampleData(if (isVideo) videoTrack else audioTrack, buf, info)
                    } else {
                        val copy = ByteBuffer.allocate(info.size)
                        copy.put(buf)
                        copy.flip()
                        val ci = MediaCodec.BufferInfo()
                        ci.set(0, info.size, info.presentationTimeUs, info.flags)
                        pending.add(Triple(isVideo, copy, ci))
                    }
                }
                val eos = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
                codec.releaseOutputBuffer(idx, false)
                if (eos) return
            }
        }
    }

    /** 映像と音の両方の形式がわかったら、ファイルへの書き込みを始める */
    private fun tryStart() {
        if (started || videoTrack < 0 || (audio != null && audioTrack < 0)) return
        muxer!!.start()
        started = true
        for ((isVideo, b, i) in pending) {
            muxer!!.writeSampleData(if (isVideo) videoTrack else audioTrack, b, i)
        }
        pending.clear()
    }

    /** 書き出しを終えて保存する。保存した場所を返す（取り消しのときは null） */
    fun finish(cancel: Boolean): String? {
        try {
            if (!cancel) {
                val v = video
                if (v != null) {
                    var idx = v.dequeueInputBuffer(10_000)
                    var t = 0
                    while (idx < 0 && t < 200) {
                        drain(v, true, false)
                        idx = v.dequeueInputBuffer(10_000)
                        t++
                    }
                    if (idx >= 0) {
                        v.queueInputBuffer(idx, 0, 0, frameIndex * 1_000_000L / fps, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                    }
                    drain(v, true, true)
                }
                val a = audio
                if (a != null) {
                    feedAudio(frameIndex * 1_000_000L / fps, true)
                    drain(a, false, true)
                }
            }
        } finally {
            try { video?.stop() } catch (e: Exception) {}
            try { video?.release() } catch (e: Exception) {}
            try { audio?.stop() } catch (e: Exception) {}
            try { audio?.release() } catch (e: Exception) {}
            try { if (started) muxer?.stop() } catch (e: Exception) {}
            try { muxer?.release() } catch (e: Exception) {}
            try { outPfd?.close() } catch (e: Exception) {}
            video = null
            audio = null
            muxer = null
            outPfd = null
        }
        val uri = outUri
        if (cancel || !started) {
            if (uri != null) {
                try { context.contentResolver.delete(uri, null, null) } catch (e: Exception) {}
            }
            outFile?.delete()
            return null
        }
        if (uri != null) {
            val values = ContentValues()
            values.put(MediaStore.Video.Media.IS_PENDING, 0)
            context.contentResolver.update(uri, values, null, null)
            savedUri = uri
        }
        return outLabel
    }

    /** 保存した動画を、YouTube などのアプリに渡すための指示 */
    fun shareIntent(): Intent? {
        val uri = savedUri ?: return null
        val i = Intent(Intent.ACTION_SEND)
        i.type = "video/mp4"
        i.putExtra(Intent.EXTRA_STREAM, uri)
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        return i
    }
}
