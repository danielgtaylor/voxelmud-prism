import CoreAudio
import Foundation
import os

// Single producer. Never wait for the UI thread and never allocate or perform
// IPC in the audio callback. The WebView receives only the latest mono window.
final class WindowBuffer {
  // The IO callback owns the ring. If a snapshot collides with a read,
  // skip the snapshot and preserve the continuous samples for the next one.
  private var ring = [Int16](repeating: 0, count: 2048)
  private var head = 0
  private var sum: Float = 0
  private var count = 0
  private var frames = 0
  private struct Snapshot {
    var samples = [Int16](repeating: 0, count: 2048)
    var frames = 0
  }
  private let state = OSAllocatedUnfairLock(initialState: Snapshot())
  let factor: Int
  let rate: Double
  init(rate: Double) {
    factor = max(1, Int(ceil(rate / 64000)))
    self.rate = rate / Double(factor)
  }
  func process(_ data: UnsafeBufferPointer<Float>) {
    for value in data {
      sum += value.isFinite ? max(-1, min(value, 1)) : 0
      count += 1
      if count == factor {
        ring[head] = Int16(clamping: Int((sum / Float(factor)) * 32767)).littleEndian
        head = (head + 1) & 2047
        frames += 1
        sum = 0
        count = 0
      }
    }
    _ = state.withLockIfAvailableUnchecked { output in
      ring.withUnsafeBytes { bytes in
        output.samples.withUnsafeMutableBytes { dest in
          let pos = head * 2
          memcpy(dest.baseAddress!, bytes.baseAddress! + pos, 4096 - pos)
          if pos > 0 { memcpy(dest.baseAddress! + 4096 - pos, bytes.baseAddress!, pos) }
        }
      }
      output.frames = frames
    }
  }
  func take() -> (Data, Double)? {
    state.withLockUnchecked { output in
      let n = output.frames
      guard n > 0 else { return nil }
      output.frames = 0
      return (output.samples.withUnsafeBytes { Data($0) }, Double(n) / rate)
    }
  }
  static func test() {
    for rate in [44100, 48000, 96000] {
      let buffer = WindowBuffer(rate: Double(rate))
      precondition(buffer.take() == nil)
      let signal = (0..<8192).map {
        Float(0.42 * sin(2 * Double.pi * 440 * Double($0) / Double(rate)))
      }
      for block in stride(from: 0, to: 8192, by: 256) {
        signal[block..<(block + 256)].withUnsafeBufferPointer { buffer.process($0) }
      }
      let (bytes, t) = buffer.take()!
      precondition(abs(t - 8192 / Double(rate)) < 1e-6)
      precondition(bytes.count == 4096 && buffer.take() == nil)
      bytes.withUnsafeBytes { bytes in
        let pcm = bytes.bindMemory(to: Int16.self)
        for i in 0..<2048 {
          let j = 8192 - (2048 - i) * buffer.factor
          let expected = signal[j..<(j + buffer.factor)].reduce(0, +) / Float(buffer.factor)
          precondition(abs(Float(pcm[i]) / 32767 - expected) < 0.00004)
        }
      }
      print("Passed mono window at", rate, "Hz ->", buffer.rate)
    }
  }
}
final class SystemTap {
  private var tap: AudioObjectID = 0
  private var device: AudioObjectID = 0
  private var proc: AudioDeviceIOProcID?
  private var timer: Timer?
  private var onRouteChange: AudioObjectPropertyListenerBlock?
  private var route = AudioObjectPropertyAddress(
    mSelector: kAudioHardwarePropertyDefaultOutputDevice, mScope: kAudioObjectPropertyScopeGlobal,
    mElement: kAudioObjectPropertyElementMain)
  private var format = AudioObjectPropertyAddress(
    mSelector: kAudioTapPropertyFormat, mScope: kAudioObjectPropertyScopeGlobal,
    mElement: kAudioObjectPropertyElementMain)
  private var epoch = 0
  var changed: (() -> Void)?
  private func check(_ status: OSStatus) throws {
    if status != noErr { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
  }
  func start(_ output: @escaping (String, Double, Double) -> Void) throws {
    stop()
    let desc = CATapDescription(monoGlobalTapButExcludeProcesses: [])
    desc.name = "Prism music"
    desc.isPrivate = true
    desc.muteBehavior = .unmuted
    try check(AudioHardwareCreateProcessTap(desc, &tap))
    let aggregate: [String: Any] = [
      kAudioAggregateDeviceNameKey: "Prism analysis", kAudioAggregateDeviceUIDKey: UUID().uuidString,
      kAudioAggregateDeviceIsPrivateKey: true, kAudioAggregateDeviceTapAutoStartKey: true,
      kAudioAggregateDeviceTapListKey: [[kAudioSubTapUIDKey: desc.uuid.uuidString]],
    ]
    try check(AudioHardwareCreateAggregateDevice(aggregate as CFDictionary, &device))
    var address = AudioObjectPropertyAddress(
      mSelector: kAudioTapPropertyFormat, mScope: kAudioObjectPropertyScopeGlobal,
      mElement: kAudioObjectPropertyElementMain)
    var asbd = AudioStreamBasicDescription()
    var size = UInt32(MemoryLayout.size(ofValue: asbd))
    try check(AudioObjectGetPropertyData(tap, &address, 0, nil, &size, &asbd))
    guard asbd.mFormatID == kAudioFormatLinearPCM, asbd.mFormatFlags & kAudioFormatFlagIsFloat != 0,
      asbd.mBitsPerChannel == 32, asbd.mChannelsPerFrame == 1, asbd.mSampleRate >= 8000,
      asbd.mSampleRate <= 384000
    else {
      throw NSError(domain: "Prism audio format", code: 1)
    }
    let window = WindowBuffer(rate: asbd.mSampleRate)
    try check(
      AudioDeviceCreateIOProcIDWithBlock(&proc, device, nil) { _, input, _, _, _ in
        guard input.pointee.mNumberBuffers == 1 else { return }
        let buffer = input.pointee.mBuffers
        guard let data = buffer.mData else { return }
        window.process(
          UnsafeBufferPointer(
            start: data.assumingMemoryBound(to: Float.self), count: Int(buffer.mDataByteSize) / 4))
      })
    try check(AudioDeviceStart(device, proc))
    let tick = Timer(timeInterval: 0.02, repeats: true) { _ in
      if let (pcm, t) = window.take() { output(pcm.base64EncodedString(), window.rate, t) }
    }
    RunLoop.main.add(tick, forMode: .common)
    timer = tick
    let token = epoch
    let listener: AudioObjectPropertyListenerBlock = { [weak self] _, _ in
      guard let self, self.epoch == token else { return }
      self.stop()
      self.changed?()
    }
    onRouteChange = listener
    AudioObjectAddPropertyListenerBlock(
      AudioObjectID(kAudioObjectSystemObject), &route, .main, listener)
    AudioObjectAddPropertyListenerBlock(tap, &format, .main, listener)
  }
  func stop() {
    epoch += 1
    if let listener = onRouteChange {
      AudioObjectRemovePropertyListenerBlock(
        AudioObjectID(kAudioObjectSystemObject), &route, .main, listener)
      AudioObjectRemovePropertyListenerBlock(tap, &format, .main, listener)
      onRouteChange = nil
    }
    timer?.invalidate()
    timer = nil
    if let proc {
      AudioDeviceStop(device, proc)
      AudioDeviceDestroyIOProcID(device, proc)
      self.proc = nil
    }
    if device != 0 {
      AudioHardwareDestroyAggregateDevice(device)
      device = 0
    }
    if tap != 0 {
      AudioHardwareDestroyProcessTap(tap)
      tap = 0
    }
  }
  deinit { stop() }
}
