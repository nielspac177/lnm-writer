# Electrophysiology figures: design principles and reporting standards

What to check, and what a "why it works" annotation can point to, for each family of electrophysiology figure. Each principle cites the standards or methods papers behind it; every DOI was resolved on CrossRef on 2026-12-16 and its title, first author, year and journal checked. These are summaries in our own words, not quotations. Wording beyond a source's explicit recommendation is marked "(inference)".

## 0. Cross-cutting rules (apply to every family)

1. **Show the distribution, not just a bar and SEM.** Plot individual subjects or units, or use strip, violin or raincloud plots, because summary bars hide differences in distribution and n.
   Weissgerber et al. 2015 PLoS Biol, doi:10.1371/journal.pbio.1002128; Weissgerber et al. 2019 Circulation, doi:10.1161/CIRCULATIONAHA.118.037777; Allen et al. 2019 Wellcome Open Res, doi:10.12688/wellcomeopenres.15191.1; Riedel et al. 2022 Clin Sci, doi:10.1042/CS20220287 (a journal audit showing bar graphs of continuous data are still common).
2. **Say what the error bars are, and prefer confidence intervals and effect sizes.** SD, SEM and CI cannot be read interchangeably. Estimation plots show the effect size and its CI directly.
   Cumming et al. 2007 J Cell Biol, doi:10.1083/jcb.200611141; Krzywinski & Altman 2013 Nat Methods, doi:10.1038/nmeth.2659; Ho et al. 2019 Nat Methods, doi:10.1038/s41592-019-0470-3.
3. **Fit the figure to the message and the medium, and don't trust the plotting defaults.** Rougier et al. 2014 PLoS Comput Biol, doi:10.1371/journal.pcbi.1003833; Jambor et al. 2021 PLoS Biol, doi:10.1371/journal.pbio.3001161 (scale bars, legible labels, colour-blind-safe annotation of image-based panels).
4. **Encode the key comparison as position on a common scale.** Readers judge position most accurately, then length, then angle, area and colour. Put the critical contrast on a shared axis, not in colour intensity.
   Cleveland & McGill 1984 J Am Stat Assoc, doi:10.1080/01621459.1984.10478080.
5. **High-dimensional neural data need small multiples, shared axes and explicit dimension reduction.** Allen, Erhardt & Calhoun 2012 Neuron, doi:10.1016/j.neuron.2012.05.001.
6. **Don't plot data selected with the same contrast you then display (circularity).** Time windows, ROIs, channels or units chosen from the effect inflate it. Show the selection criterion, or use independent data.
   Kriegeskorte et al. 2009 Nat Neurosci, doi:10.1038/nn.2303; Kilner 2013 Clin Neurophysiol, doi:10.1016/j.clinph.2013.03.024.

Verified references in this section: 14.

---

## 1. EEG / MEG (ERPs, topoplots, time-frequency, source, connectivity)

1. **Report enough to reproduce the figure:** reference scheme, filters (type, order, cut-offs), baseline window, epoch counts after rejection per condition, and the statistic plotted. The committee guidelines and COBIDAS MEEG list these items, and ARTEM-IS turns them into a structured reporting tool.
   Picton et al. 2000 Psychophysiology, doi:10.1111/1469-8986.3720127; Keil et al. 2014 Psychophysiology 51:1-21, doi:10.1111/psyp.12147 (online 2013); Gross et al. 2013 NeuroImage, doi:10.1016/j.neuroimage.2012.10.001; Pernet et al. 2020 Nat Neurosci, doi:10.1038/s41593-020-00709-0; Styles et al. 2021 NeuroImage, doi:10.1016/j.neuroimage.2021.118721; Clayson et al. 2019 Psychophysiology, doi:10.1111/psyp.13437 (an audit showing these items are often missing).
2. **Plot ERP time courses with uncertainty and individual-subject information.** Use group-mean waveforms with CI bands, difference waves with CIs, and individual subjects or onset distributions, rather than the mean alone.
   Rousselet, Foxe & Bolam 2016 Eur J Neurosci, doi:10.1111/ejn.13400; Rousselet, Pernet & Wilcox 2017 Eur J Neurosci, doi:10.1111/ejn.13610.
3. **Don't read onset latency or location off a cluster plot.** A significant cluster supports an effect somewhere in the cluster, not at its first time point or exact sensors. Shade the cluster extent and caption it as such.
   Maris & Oostenveld 2007 J Neurosci Methods, doi:10.1016/j.jneumeth.2007.03.024; Sassenhagen & Draschkow 2019 Psychophysiology, doi:10.1111/psyp.13335; Pernet et al. 2015 J Neurosci Methods, doi:10.1016/j.jneumeth.2014.08.003. Luck & Gaspelin 2017 Psychophysiology, doi:10.1111/psyp.12639, show how windows and electrodes chosen after viewing the data produce spurious effects.
4. **Filtering changes ERP shape and timing, so state the filter on the figure.** Causal, acausal and high-pass filters can shift onsets or create artefactual components. Annotate the filter whenever onsets or slow components are the claim.
   Widmann, Schröger & Maess 2015 J Neurosci Methods, doi:10.1016/j.jneumeth.2014.08.002; Rousselet 2012 Front Psychol, doi:10.3389/fpsyg.2012.00131; VanRullen 2011 Front Psychol, doi:10.3389/fpsyg.2011.00365 (latency fallacies).
5. **Topographies and time-frequency maps:** state the reference, because a topography is reference-dependent while global field power and dissimilarity are not. State the TF baseline and normalisation (dB, % change, z), plus the trial count and evoked power for phase-coherence (ITPC) maps. Show eye-movement and muscle controls for high-frequency (gamma) effects.
   Murray, Brunet & Michel 2008 Brain Topogr, doi:10.1007/s10548-008-0054-5; Grandchamp & Delorme 2011 Front Psychol, doi:10.3389/fpsyg.2011.00236; van Diepen & Mazaheri 2018 Sci Rep, doi:10.1038/s41598-018-20423-z; Yuval-Greenberg et al. 2008 Neuron, doi:10.1016/j.neuron.2008.03.027; Babiloni et al. 2020 Clin Neurophysiol (IFCN), doi:10.1016/j.clinph.2019.06.234 (spectral and topographic analysis of resting EEG).
6. **Source and connectivity figures must declare their estimator and their leakage risk.** Sensor-space coherence maps can show volume conduction. Prefer measures that ignore zero-lag coupling (imaginary coherency, wPLI). Source maps are smoothed estimates whose spatial spread depends on the method, and source-space coupling can include "ghost" interactions.
   Nolte et al. 2004 Clin Neurophysiol, doi:10.1016/j.clinph.2004.04.029; Vinck et al. 2011 NeuroImage, doi:10.1016/j.neuroimage.2011.01.055; Haufe et al. 2013 NeuroImage, doi:10.1016/j.neuroimage.2012.09.036; Schoffelen & Gross 2009 Hum Brain Mapp, doi:10.1002/hbm.20745; Bastos & Schoffelen 2016 Front Syst Neurosci, doi:10.3389/fnsys.2015.00175; Palva et al. 2018 NeuroImage, doi:10.1016/j.neuroimage.2018.02.032; Mahjoory et al. 2017 NeuroImage, doi:10.1016/j.neuroimage.2017.02.076; Hauk, Stenroos & Treder 2022 NeuroImage, doi:10.1016/j.neuroimage.2022.119177.
   Data-sharing standards that make figures regenerable: Pernet et al. 2019 Sci Data (EEG-BIDS), doi:10.1038/s41597-019-0104-8; Niso et al. 2018 Sci Data (MEG-BIDS), doi:10.1038/sdata.2018.110.

Verified references in this section: 32.

---

## 2. Intracranial (sEEG / ECoG: electrode renders, high-gamma maps, seizure onset and propagation)

1. **Follow iEEG reporting and data standards.** Report the electrode type, contact size and spacing, reference, coordinate space, and how anatomical labels were assigned. iEEG-BIDS defines the electrode and coordinate-system metadata, and Mercier et al. collect current good practice.
   Holdgraf et al. 2019 Sci Data (iEEG-BIDS), doi:10.1038/s41597-019-0105-7; Mercier et al. 2022 NeuroImage, doi:10.1016/j.neuroimage.2022.119438.
2. **Electrode renders: show contacts in the individual's anatomy first, and say how they got there.** Give the coregistration (CT to MRI), any brain-shift correction or projection to the surface (ECoG), and whether group plots are warped to a template (MNI or fsaverage) with labels from a named atlas.
   Hermes et al. 2010 J Neurosci Methods, doi:10.1016/j.jneumeth.2009.10.005; Dykstra et al. 2012 NeuroImage, doi:10.1016/j.neuroimage.2011.11.046; Groppe et al. 2017 J Neurosci Methods (iELVis), doi:10.1016/j.jneumeth.2017.01.022; Hamilton et al. 2017 Front Neuroinform (img_pipe), doi:10.3389/fninf.2017.00062; Stolk et al. 2018 Nat Protoc (FieldTrip iEEG), doi:10.1038/s41596-018-0009-6; Lucas et al. 2024 Epilepsia (iEEG-recon), doi:10.1111/epi.17863.
3. **High-gamma and broadband activity:** define the band and the normalisation, and don't present it as a narrowband rhythm. High-gamma tracks local population spiking and broadband (1/f) power shifts, so caption it as an activity index.
   Lachaux et al. 2012 Prog Neurobiol, doi:10.1016/j.pneurobio.2012.06.008; Ray & Maunsell 2011 PLoS Biol, doi:10.1371/journal.pbio.1000610; Manning et al. 2009 J Neurosci, doi:10.1523/JNEUROSCI.2041-09.2009; Miller et al. 2009 PLoS Comput Biol, doi:10.1371/journal.pcbi.1000609.
4. **State the montage and reference.** Bipolar, common-average and white-matter references change which contacts look "active". In ECoG, spatial filtering and artefacts change the apparent high-gamma topography.
   Li et al. 2018 NeuroImage, doi:10.1016/j.neuroimage.2018.08.020; Liu et al. 2015 J Neural Eng, doi:10.1088/1741-2560/12/5/056008.
5. **Seizure onset and propagation:** show the raw trace alongside any filtered or quantified view, because high-pass filtering sharp transients can produce "false ripples". Make onset and epileptogenicity maps from a defined, quantitative marker (for example the Epileptogenicity Index, or the fast-activity, preictal-spike and suppression "fingerprint"). Normal-iEEG atlases provide the reference for what is abnormal.
   Bénar et al. 2010 Clin Neurophysiol, doi:10.1016/j.clinph.2009.10.019; Bartolomei et al. 2008 Brain, doi:10.1093/brain/awn111; Grinenko et al. 2018 Brain, doi:10.1093/brain/awx306; Frauscher et al. 2018 Brain, doi:10.1093/brain/awy035.

Verified references in this section: 19.

---

## 3. Single units / Neuropixels (rasters, PSTHs, waveforms, tuning, population trajectories)

1. **Every unit-level figure should carry its isolation-quality evidence:** mean waveform across channels, autocorrelogram with refractory-period violations, amplitude over time, and quantitative cluster metrics (isolation distance, L-ratio, false-positive and false-negative estimates). State the inclusion thresholds.
   Schmitzer-Torbert et al. 2005 Neuroscience, doi:10.1016/j.neuroscience.2004.09.066; Hill, Mehta & Kleinfeld 2011 J Neurosci, doi:10.1523/JNEUROSCI.0971-11.2011; Harris et al. 2016 Nat Neurosci, doi:10.1038/nn.4365; Pachitariu et al. 2024 Nat Methods (Kilosort4), doi:10.1038/s41592-024-02232-7; Buccino et al. 2020 eLife (SpikeInterface), doi:10.7554/eLife.61834. Refractory-period contamination estimator (Llobet et al., bioRxiv about 2022): **UNVERIFIED** (no resolving DOI found).
2. **For probe recordings, show stability and location:** a drift raster (depth by time, with the motion estimate), probe trajectory and histology, and the QC criteria. These make results comparable across sessions and labs.
   Steinmetz et al. 2018 Curr Opin Neurobiol, doi:10.1016/j.conb.2018.01.009; Steinmetz et al. 2021 Science (Neuropixels 2.0), doi:10.1126/science.abf4588; Siegle et al. 2021 Nature, doi:10.1038/s41586-020-03171-x; International Brain Laboratory (Banga et al.) 2025 eLife, doi:10.7554/eLife.100840.
3. **Don't overclaim how many neurons, or which neurons, you recorded.** Sorting misses and merges units, especially sparse ones. Waveform-based cell classes are useful but probabilistic, so caption class labels with the features used.
   Pedreira et al. 2012 J Neurosci Methods, doi:10.1016/j.jneumeth.2012.07.010; Trainito et al. 2019 Curr Biol, doi:10.1016/j.cub.2019.07.051.
4. **For PSTHs, state the bin width or kernel and choose it on principle.** The bin size or kernel bandwidth sets the apparent temporal precision. Pair the PSTH with a trial-sorted raster so single-trial variability stays visible.
   Shimazaki & Shinomoto 2007 Neural Comput, doi:10.1162/neco.2007.19.6.1503; Nawrot, Aertsen & Rotter 1999 J Neurosci Methods, doi:10.1016/S0165-0270(99)00127-2; Kass, Ventura & Brown 2005 J Neurophysiol, doi:10.1152/jn.00648.2004.
5. **For population trajectories, name the dimensionality-reduction method, the variance explained, and the preprocessing.** Low-dimensional trajectories depend on smoothing, normalisation and the method (PCA, GPFA, dPCA, ...).
   Cunningham & Yu 2014 Nat Neurosci, doi:10.1038/nn.3776.
   Data standard for regenerable figures: Rübel et al. 2022 eLife (NWB), doi:10.7554/eLife.78362.

Verified references in this section: 17 (plus 1 UNVERIFIED).

---

## 4. LFP (spectra, aperiodic/periodic, bursts, phase-amplitude coupling)

1. **Separate periodic from aperiodic components before calling something an oscillation.** Plot the log-log spectrum with the fitted aperiodic (1/f) component, and report peak power above that fit, not raw band power. Band-power changes can come from shifts in offset or exponent alone.
   Donoghue et al. 2020 Nat Neurosci, doi:10.1038/s41593-020-00744-x; Gerster et al. 2022 Neuroinformatics, doi:10.1007/s12021-022-09581-8; Donoghue, Schaworonkow & Voytek 2022 Eur J Neurosci, doi:10.1111/ejn.15361; Miller et al. 2009 PLoS Comput Biol, doi:10.1371/journal.pcbi.1000609.
2. **Show that a rhythm is present, show its waveform, and show whether it is sustained or bursty.** Include single trials or burst rasters alongside averages, because averaged power can turn transient bursts into apparent sustained rhythms. Non-sinusoidal waveform shape carries information and can create artefactual harmonics or coupling.
   Jones 2016 Curr Opin Neurobiol, doi:10.1016/j.conb.2016.06.010; van Ede et al. 2018 Trends Neurosci, doi:10.1016/j.tins.2018.04.004; Cole & Voytek 2017 Trends Cogn Sci, doi:10.1016/j.tics.2016.12.008.
3. **Phase-amplitude coupling (PAC) figures:** show the comodulogram with surrogate-based significance, the phase-binned amplitude histogram, and the raw or filtered traces. Rule out sharp edges, non-sinusoidal waveforms and spectral leakage as the source of the coupling.
   Tort et al. 2010 J Neurophysiol, doi:10.1152/jn.00106.2010; Aru et al. 2015 Curr Opin Neurobiol, doi:10.1016/j.conb.2014.08.002; Kramer, Tort & Kopell 2008 J Neurosci Methods, doi:10.1016/j.jneumeth.2008.01.020; Jurkiewicz et al. 2021 Neuroinformatics, doi:10.1007/s12021-020-09487-3.
4. **Report the spectral estimator** (multitaper bandwidth, window length, frequency resolution), because it sets the smoothness and resolution of every spectrum and spectrogram shown.
   Mitra & Pesaran 1999 Biophys J, doi:10.1016/S0006-3495(99)77236-X.
5. **Caption the LFP's likely spatial origin carefully.** The LFP can be volume-conducted from millimetres away, and the reference or montage (for example bipolar or CSD) determines how local the signal is.
   Buzsáki, Anastassiou & Koch 2012 Nat Rev Neurosci, doi:10.1038/nrn3241; Kajikawa & Schroeder 2011 Neuron, doi:10.1016/j.neuron.2011.09.029; Herreras 2016 Front Neural Circuits, doi:10.3389/fncir.2016.00101.

Verified references in this section: 16 (Miller 2009 is also counted under Intracranial).

---

## 5. DBS recordings (STN/GPi LFP, beta bursts, evoked potentials, sensing devices, lead renders)

1. **Define beta bursts explicitly and show them.** Plot the amplitude envelope with the threshold line, and give the threshold rule (for example the 75th percentile) and the minimum duration. Report burst duration and amplitude distributions, not only mean beta power. Check that the result holds across thresholds.
   Tinkhauser et al. 2017 Brain, doi:10.1093/brain/awx010; Tinkhauser et al. 2017 Brain, doi:10.1093/brain/awx252; Little et al. 2019 PLoS Biol, doi:10.1371/journal.pbio.3000479; van Ede et al. 2018 Trends Neurosci, doi:10.1016/j.tins.2018.04.004.
2. **Tie spectral figures to the clinical state.** Plot beta power or peaks against symptom scores, and against medication and stimulation conditions, with individual hemispheres shown.
   Kühn et al. 2006 Eur J Neurosci, doi:10.1111/j.1460-9568.2006.04717.x; Neumann et al. 2016 Mov Disord, doi:10.1002/mds.26759; Little et al. 2013 Ann Neurol, doi:10.1002/ana.23951.
3. **For sensing-enabled implants (e.g. Percept), show the artefacts and report the configuration.** ECG, stimulation and movement artefacts contaminate chronic LFPs. Show spectra before and after artefact removal with the stimulation and artefact frequencies marked. Report the sensing contacts, stimulation state, frequency band and recording period for each trace.
   Thenaisie et al. 2021 J Neural Eng, doi:10.1088/1741-2552/ac1d5b; Hammer et al. 2022 Stereotact Funct Neurosurg, doi:10.1159/000521431; Feldmann et al. 2022 npj Parkinsons Dis, doi:10.1038/s41531-022-00301-2; Neumann et al. 2023 Mov Disord, doi:10.1002/mds.29415.
4. **Stimulation-evoked responses (e.g. ERNA, evoked potentials) need stimulation parameters and the artefact epoch marked.** Give the pulse width, amplitude, frequency and contact, and show how the stimulation artefact was handled before the response window.
   Sinclair et al. 2018 Ann Neurol, doi:10.1002/ana.25234; Wiest et al. 2020 Neurobiol Dis, doi:10.1016/j.nbd.2020.105019.
5. **Lead and recording-site renders: state the localisation pipeline and template space.** Name the pipeline (e.g. Lead-DBS), the coregistration and normalisation, and the atlas used for nuclei. For group "sweet-spot" maps, give the statistical model, and don't present a group map as individual anatomy.
   Horn & Kühn 2015 NeuroImage, doi:10.1016/j.neuroimage.2014.12.002; Horn et al. 2019 NeuroImage, doi:10.1016/j.neuroimage.2018.08.068; Treu et al. 2020 NeuroImage, doi:10.1016/j.neuroimage.2020.117018.

Verified references in this section: 17 (van Ede 2018 is also counted under LFP).

---

## 6. Colour (colormaps for topoplots, TF maps, electrode overlays, rasters)

1. **Don't use rainbow or jet.** Jet's non-uniform lightness creates false boundaries and hides real gradients, and it is unreadable with colour-vision deficiency (CVD) and in greyscale.
   Borland & Taylor 2007 IEEE Comput Graph Appl, doi:10.1109/MCG.2007.323435; Light & Bartlein 2004 Eos, doi:10.1029/2004EO400002; Crameri, Shephard & Heron 2020 Nat Commun, doi:10.1038/s41467-020-19160-7.
2. **Use perceptually uniform maps: sequential for magnitudes, diverging for signed quantities centred on a meaningful zero.** Use sequential maps (viridis, cividis, batlow) for power, firing rate and |t|. Use diverging maps (e.g. vik, RdBu, coolwarm) for ERP amplitude, dB change and t-maps, with the midpoint pinned to 0 and symmetric limits (inference applied to ephys).
   Moreland 2009 LNCS (ISVC), doi:10.1007/978-3-642-10520-3_9; Thyng et al. 2016 Oceanography, doi:10.5670/oceanog.2016.66; Kovesi 2015 "Good colour maps: how to design them", arXiv:1509.03700 (verified by arXiv ID); Crameri et al. 2020 (above).
3. **Design for colour-vision deficiency.** Avoid red-green contrasts as the only cue. Use CVD-optimised maps (cividis) and colour-blind-safe categorical palettes for conditions, electrodes or unit classes, and add redundant cues such as line style or markers.
   Nuñez, Anderton & Renslow 2018 PLoS One, doi:10.1371/journal.pone.0199239; Wong 2011 Nat Methods, doi:10.1038/nmeth.1618; Jambor et al. 2021 PLoS Biol, doi:10.1371/journal.pbio.3001161.
4. **The evidence for these rules is empirical, not just aesthetic.** User studies show rainbow maps perform worse on quantitative tasks than perceptually ordered maps (e.g. viridis), and that lightness ordering is what readers rely on.
   Liu & Heer 2018 Proc CHI, doi:10.1145/3173574.3174172.
5. **Always show a labelled colour bar with units and fixed, stated limits.** Use the same limits across panels that are meant to be compared. This rule is shared by the general figure guides above (Rougier 2014; Jambor 2021) (inference: the specific "fixed limits across panels" wording is ours).

Verified references in this section: 11 (Crameri counted once; Jambor also counted under cross-cutting).

---
