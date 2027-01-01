/**
 * Live 11.3.43 crashes on a Max device with an empty BlobSlot, so this one holds an MxDBlob without data.
 * @param {string} device @param {number} id
 */
const savedDevice = (device, id) => `<Devices>
<MxDeviceAudioEffect Id="0">
<LomId Value="0" /><LomIdView Value="0" /><IsExpanded Value="true" />
<On><LomId Value="0" /><Manual Value="true" /><AutomationTarget Id="${id}"><LockEnvelope Value="0" /></AutomationTarget><MidiCCOnOffThresholds><Min Value="64" /><Max Value="127" /></MidiCCOnOffThresholds></On>
<ModulationSourceCount Value="0" /><ParametersListWrapper LomId="0" /><Pointee Id="${id + 1}" />
<LastSelectedTimeableIndex Value="0" /><LastSelectedClipEnvelopeIndex Value="0" />
<LastPresetRef><Value /></LastPresetRef><LockedScripts /><IsFolded Value="false" /><ShouldShowPresetName Value="true" />
<UserName Value="" /><Annotation Value="" /><SourceContext><Value /></SourceContext><OverwriteProtectionNumber Value="2820" />
<PatchSlot><Value><MxDPatchRef Id="0">
<FileRef><RelativePathType Value="1" /><RelativePath Value="${device.replace(/^.*\//, '')}" /><Path Value="${device}" /><Type Value="2" /><LivePackName Value="" /><LivePackId Value="" /><OriginalFileSize Value="0" /><OriginalCrc Value="0" /></FileRef>
<LastModDate Value="0" /><SourceContext /><SampleUsageHint Value="0" />
</MxDPatchRef></Value></PatchSlot>
<ParameterList><ParameterList /></ParameterList><FileDropList><FileDropList /></FileDropList><IdRefList><IdRefList /></IdRefList><BlobSlot><Value><MxDBlob Id="0"><Blob></Blob><HasData Value="false" /></MxDBlob></Value></BlobSlot>
<Routables><InRoutings /><OutRoutings /><MidiInRoutings /><MidiOutRoutings /></Routables><MpeEnabled Value="false" />
</MxDeviceAudioEffect>
</Devices>`

/**
 * Live's own empty set, with the device on its first audio track.
 * @param {string} set the text of Live's empty set @param {string} device where the device is, next to the new set
 */
export function setWith(set, device) {
  if (/[&<>"]/.test(device)) throw new Error(`A set cannot hold this path as it is: ${device}`)
  const next = Number(/<NextPointeeId Value="(\d+)"/.exec(set)?.[1])
  const place = set.indexOf('<Devices />', set.indexOf('<AudioTrack '))
  if (!set.includes('<AudioTrack ') || place < 0 || Number.isNaN(next)) throw new Error("Live's empty set does not look the way it did in Live 11.3.")
  const filled = set.slice(0, place) + savedDevice(device, next) + set.slice(place + '<Devices />'.length)
  return filled.replace(`<NextPointeeId Value="${next}"`, `<NextPointeeId Value="${next + 2}"`)
}
