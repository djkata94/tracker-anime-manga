function formattaDataCinemaISO_(valoreGrezzo) {
            if (!valoreGrezzo && valoreGrezzo !== 0) return '';
            const testo = String(valoreGrezzo).trim();
            if (/^\d{4}-\d{2}-\d{2}/.test(testo)) return testo.substring(0, 10);
            const matchItaliano = testo.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
            if (matchItaliano) {
                const gg = matchItaliano[1].padStart(2, '0');
                const mm = matchItaliano[2].padStart(2, '0');
                const aaaa = matchItaliano[3];
                return aaaa + '-' + mm + '-' + gg;
            }
            const parsed = new Date(testo);
            if (!isNaN(parsed)) {
                const yyyy = parsed.getFullYear();
                const mm2 = String(parsed.getMonth() + 1).padStart(2, '0');
                const dd2 = String(parsed.getDate()).padStart(2, '0');
                return yyyy + '-' + mm2 + '-' + dd2;
            }
            return testo;
        }

        async function getCinemaDataSB_() {
            const { data, error } = await supabaseClient.from('cinema').select('*').order('titolo', { ascending: true });
            if (error) throw error;
            return (data || []).map(function(c) {
                return {
                    titolo: c.titolo, dataUscita: c.data_uscita || '', dataVisione: c.data_visione || '',
                    visione: c.visione ? 'Sì' : 'No', immagine: c.immagine || '', streaming: !!c.streaming,
                    trama: c.trama || '', generi: c.generi || '',
                    // Richiesta 66: ID TMDB, piattaforme di streaming e ultimo controllo
                    tmdbId: c.tmdb_id || null,
                    piattaforme: Array.isArray(c.piattaforme) ? c.piattaforme : [], piattaformeAgg: c.piattaforme_agg || null,
                    // Richiesta 84: biglietti della The Space card usati per questo film (0-3)
                    bigliettiCard: parseInt(c.biglietti_card) || 0,
                    // Richiesta 100: "Lascia in sala" rimanda la domanda a questa data
                    salaChiediDal: c.sala_chiedi_dal || ''
                };
            });
        }

        async function addCinemaSB_(dati) {
            const isStreaming = !!dati.streaming;
            const uscitaISO = formattaDataCinemaISO_(dati.dataUscita || '') || null;
            // Richiesta 100: messo in sala un film già vecchio (es. torna al cinema): il mese parte da oggi
            const oggi = oggiLocaleISO_();
            const giaVecchio = !isStreaming && uscitaISO && piuGiorniISO_(uscitaISO, GIORNI_IN_SALA_) <= oggi;
            const { error } = await supabaseClient.from('cinema').insert([{
                titolo: dati.titolo || '', data_uscita: uscitaISO, sala_chiedi_dal: giaVecchio ? piuGiorniISO_(oggi, GIORNI_IN_SALA_) : null,
                data_visione: null, visione: false, immagine: dati.immagine || '', streaming: isStreaming,
                trama: dati.trama || '', generi: dati.generi || '',
                tmdb_id: dati.tmdbId || null // Richiesta 66
            }]);
            if (error) throw error;
            await registraLogSB_(dati.titolo, 'CINEMA', 'CREAZIONE', 'N/D', isStreaming ? 'Da vedere (streaming)' : 'Da vedere');
            return getCinemaDataSB_();
        }

        async function toggleVisioneCinemaSB_(titolo, nuovoStato, dataVisioneISO) {
            const titoloTrim = String(titolo).trim();
            const { data: righe, error: errSel } = await supabaseClient
                .from('cinema').select('visione,data_visione,streaming').eq('titolo', titoloTrim);
            if (errSel) throw errSel;
            if (!righe || righe.length === 0) return false;

            const riga = righe[0];
            const vecchioStato = riga.visione ? 'Sì' : 'No';

            if (nuovoStato) {
                const dataFinale = formattaDataCinemaISO_(dataVisioneISO || '') || null;
                const { error: errUpd } = await supabaseClient.from('cinema')
                    .update({ data_visione: dataFinale, visione: true }).eq('titolo', titoloTrim);
                if (errUpd) throw errUpd;
                await registraLogSB_(titolo, 'CINEMA', 'COMPLETAMENTO', vecchioStato, 'Sì (' + (dataFinale || '') + ')' + (riga.streaming ? ' [streaming]' : ''));
                return { visione: 'Sì', dataVisione: dataFinale || '' };
            } else {
                const { error: errUpd } = await supabaseClient.from('cinema').update({ visione: false }).eq('titolo', titoloTrim);
                if (errUpd) throw errUpd;
                await registraLogSB_(titolo, 'CINEMA', 'CAMBIO_STATO', vecchioStato, 'No');
                return { visione: 'No', dataVisione: riga.data_visione || '' };
            }
        }

        async function trasformaCinemaInStreamingSB_(titolo) {
            const titoloTrim = String(titolo).trim();
            const { data: righe, error: errSel } = await supabaseClient.from('cinema').select('visione,streaming').eq('titolo', titoloTrim);
            if (errSel) throw errSel;
            if (!righe || righe.length === 0) return getCinemaDataSB_();

            const riga = righe[0];
            if (riga.visione) throw new Error('Questo film è già stato segnato come visto, non può tornare in streaming.');
            if (riga.streaming) return getCinemaDataSB_();

            const { error: errUpd } = await supabaseClient.from('cinema').update({ streaming: true }).eq('titolo', titoloTrim);
            if (errUpd) throw errUpd;
            return getCinemaDataSB_();
        }

        async function modificaDataVisioneCinemaSB_(titolo, nuovaDataISO) {
            const titoloTrim = String(titolo).trim();
            const { data: righe, error: errSel } = await supabaseClient.from('cinema').select('titolo').eq('titolo', titoloTrim);
            if (errSel) throw errSel;
            if (!righe || righe.length === 0) return false;

            const dataFinale = formattaDataCinemaISO_(nuovaDataISO || '') || null;
            const { error: errUpd } = await supabaseClient.from('cinema').update({ data_visione: dataFinale }).eq('titolo', titoloTrim);
            if (errUpd) throw errUpd;
            return { dataVisione: dataFinale || '' };
        }

        async function eliminaCinemaSB_(titolo) {
            const titoloTrim = String(titolo).trim();
            const { data: righe, error: errSel } = await supabaseClient.from('cinema').select('visione,streaming').eq('titolo', titoloTrim);
            if (errSel) throw errSel;
            if (!righe || righe.length === 0) return getCinemaDataSB_();

            const riga = righe[0];
            if (riga.visione) throw new Error('Non puoi eliminare un film già segnato come visto.');

            const { error: errDel } = await supabaseClient.from('cinema').delete().eq('titolo', titoloTrim);
            if (errDel) throw errDel;

            await registraLogSB_(titolo, 'CINEMA', 'CAMBIO_STATO', 'Da vedere', 'ELIMINATO');

            return getCinemaDataSB_();
        }

        function caricaDatiCinema() {
            document.getElementById('loadingCinema').style.display = 'block';
            document.getElementById('cinemaContent').style.display = 'none';

            getCinemaDataSB_().then(function(data) {
                cinemaList = data || [];
                document.getElementById('loadingCinema').style.display = 'none';
                document.getElementById('cinemaContent').style.display = 'block';
                renderListCinema();
                // Richiesta 66: piattaforme in background; poi (Richiesta 100) i film
                // non più in sala, a fine animazione di cambio sezione
                aggiornaPiattaformeCinema_()
                    .catch(function(err) { console.warn('Piattaforme film non aggiornate:', err); })
                    .then(function() { setTimeout(chiediFilmScaduti_, 1200); });
                // Richiesta 84: riquadro The Space card nel banner
                caricaCartaTheSpace_().catch(function(err) { console.warn('The Space card non letta:', err); });
            }).catch(function(err) {
                console.error('Errore caricamento Cinema: ', err);
                document.getElementById('loadingCinema').innerText = '⚠️ Errore durante il caricamento dei dati.';
            });
        }

        // Converte una data ISO "YYYY-MM-DD" nel formato italiano "GG/MM/AAAA" per la visualizzazione
        function formattaDataItalianaCinema_(isoDate) {
            if (!isoDate) return '-';
            const parti = String(isoDate).split('-');
            if (parti.length !== 3) return isoDate;
            return parti[2] + '/' + parti[1] + '/' + parti[0];
        }

        // Converte una data italiana "GG/MM/AAAA" (digitata dall'utente) in formato ISO "YYYY-MM-DD"
        // Restituisce null se il formato non è valido.
        function parseDataItalianaCinema_(dataItaliana) {
            if (!dataItaliana) return null;
            const match = String(dataItaliana).trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
            if (!match) return null;
            const gg = match[1].padStart(2, '0');
            const mm = match[2].padStart(2, '0');
            const aaaa = match[3];
            return aaaa + '-' + mm + '-' + gg;
        }

        // --- SUGGERIMENTI CINEMA (Richiesta 35) ---
        // Niente id salvato: search-first sul titolo, poi recommendations.
        // Stesso overlay delle serie (mostraSuggOverlay_), trama progressiva.
        // 💡 Suggerimenti film (Richiesta 65). La tabella cinema non ha l'ID
        // TMDB: il film di partenza si cerca per titolo e, tra i risultati, si
        // prende quello dell'anno di uscita salvato (±1, così Il re leone del
        // 2019 non diventa quello del 1994). Fino a 40 consigli (tmdb-proxy,
        // pagine 1-2), solo film dal 2000 (scelta dell'owner), tolti quelli già
        // in lista per titolo E anno (un remake con lo stesso titolo non è il
        // tuo film), ordinati per voto (R63), 10 in vista + "Altri N".
        const ANNO_MINIMO_SUGG_FILM_ = 2000;

        function annoDaData_(s) {
            const m = String(s || '').match(/(\d{4})/);
            return m ? parseInt(m[1]) : null;
        }

        async function getSuggCinema_(titolo, annoSalvato) {
            const sres = await supabaseClient.functions.invoke('tmdb-proxy', {
                body: { action: 'search', query: titolo }
            });
            if (sres.error) throw new Error('Impossibile contattare TMDB. Riprova più tardi.');
            const cand = sres.data;
            if (cand && cand.error) throw new Error(cand.error);
            if (!Array.isArray(cand) || cand.length === 0 || !cand[0].id) {
                throw new Error('Film non trovato su TMDB.');
            }
            let base = cand[0];
            if (annoSalvato) {
                const tc = normTitoloSugg_(titolo);
                const stessoAnno = function(c) { const a = annoDaData_(c.anno); return a && Math.abs(a - annoSalvato) <= 1; };
                base = cand.find(function(c) { return stessoAnno(c) && normTitoloSugg_(c.titolo) === tc; })
                    || cand.find(stessoAnno)
                    || cand[0];
            }
            const rres = await supabaseClient.functions.invoke('tmdb-proxy', {
                body: { action: 'movie_recommendations', id: base.id }
            });
            if (rres.error) throw new Error('Impossibile contattare TMDB. Riprova più tardi.');
            const data = rres.data;
            if (data && data.error) throw new Error(data.error);
            const lista = Array.isArray(data) ? data : [];
            // TMDB mischia film e serie: tieni solo film
            return { baseId: base.id, consigli: lista.filter(function(m) { return !m.tipo || m.tipo === 'movie'; }) };
        }

        async function suggCinema_(titolo) {
            showToast('Cerco suggerimenti…');
            try {
                const item = cinemaList.find(function(x) { return x && x.titolo === titolo; });
                // Film posseduti: titolo → anni di uscita (per riconoscere i remake)
                const posseduti = {};
                cinemaList.forEach(function(x) {
                    if (!x || !x.titolo) return;
                    const k = normTitoloSugg_(x.titolo);
                    (posseduti[k] = posseduti[k] || []).push(annoDaData_(x.dataUscita));
                });
                const giaTuo = function(c) {
                    const anni = posseduti[normTitoloSugg_(c.titolo)];
                    if (!anni) return false;
                    const a = annoDaData_(c.anno);
                    return anni.some(function(x) { return !x || !a || Math.abs(x - a) <= 1; });
                };
                const res = await getSuggCinema_(titolo, item ? annoDaData_(item.dataUscita) : null);
                const visti = {};
                visti[res.baseId] = true;
                const lista = res.consigli.filter(function(c) {
                    if (!c || !c.id || visti[c.id]) return false;
                    visti[c.id] = true;
                    if (giaTuo(c)) return false;
                    const a = annoDaData_(c.anno);
                    return !a || a >= ANNO_MINIMO_SUGG_FILM_;
                });
                ordinaPerVotoSugg_(lista);
                mostraSuggCinemaOverlay_(titolo, lista.slice(0, 10), lista.slice(10));
            } catch (err) {
                showToast(err.message || 'Suggerimenti non disponibili.', 'error');
            }
        }

        window.suggCinema_ = suggCinema_;

        function cardSuggCinema_(c, i) {
            const imgFull = c.immagine ? c.immagine.replace('/w342', '/w500') : '';
            const img = c.immagine
                ? '<img src="' + escapeHtmlSugg_(c.immagine) + '" alt="" style="width:45px;height:65px;border-radius:6px;object-fit:cover;flex-shrink:0;border:1px solid var(--border-color);cursor:zoom-in;" loading="lazy" onclick="apriLightbox(\'' + escapeHtmlSugg_(imgFull).replace(/'/g, "\\'") + '\')">'
                : '<div style="width:45px;height:65px;border-radius:6px;flex-shrink:0;border:1px solid var(--border-color);"></div>';
            const meta = [c.anno || '', (c.voto !== null && c.voto !== undefined) ? '⭐ ' + c.voto : ''].filter(Boolean).join(' · ');
            const titoloAdd = String(c.titolo || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
            const addBtn = '<button class="action-icon-btn" style="flex-shrink:0;color:var(--primary);font-size:16px;font-weight:700;" onclick="suggAggiungiCinema_(' + c.id + ', \'' + escapeHtmlSugg_(titoloAdd) + '\')" title="Carica nella scheda nuovo film">＋</button>';
            return '<div style="display:flex;gap:12px;align-items:flex-start;">' + img +
                '<div style="min-width:0;flex:1;"><div style="font-weight:600;">' + escapeHtmlSugg_(c.titolo) + '</div>' +
                '<div id="suggFilmMeta' + i + '" style="font-size:12px;opacity:0.7;">' + escapeHtmlSugg_(meta) + '</div>' +
                '<div id="suggFilmTrama' + i + '" class="sugg-trama" title="Clicca per espandere/comprimere" onclick="this.classList.toggle(\'trama-aperta\')" style="font-size:12px;opacity:0.85;margin-top:4px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;"></div></div>' + addBtn + '</div>';
        }

        function mostraSuggCinemaOverlay_(titoloBase, primi, altri) {
            mostraSuggOverlay_(titoloBase, [], 'cinema');
            const gen = suggGen_;
            const lista = document.getElementById('suggOverlayLista');
            let html = primi.length
                ? primi.map(function(c, i) { return cardSuggCinema_(c, i); }).join('')
                : '<p style="font-size:13px;opacity:0.75;margin:0;">Nessun suggerimento nuovo: li hai già tutti in lista.</p>';
            if (altri.length > 0) {
                html += '<details id="suggFilmAltri" style="border-top:1px solid var(--border-color);padding-top:8px;">' +
                    '<summary style="cursor:pointer;font-size:13px;opacity:0.85;">Altri ' + altri.length + ' suggerimenti</summary>' +
                    '<div style="display:flex;flex-direction:column;gap:10px;margin-top:10px;">' +
                    altri.map(function(c, i) { return cardSuggCinema_(c, primi.length + i); }).join('') + '</div></details>';
            }
            lista.innerHTML = html;
            const tutti = primi.concat(altri);
            const completati = {};
            // Trama subito (italiana o tradotta), poi i generi dal dettaglio
            const completa = function(da, a) {
                tutti.slice(da, a).forEach(function(c, k) {
                    const i = da + k;
                    if (completati[i]) return;
                    completati[i] = true;
                    const tramaEl = document.getElementById('suggFilmTrama' + i);
                    const testo = c.trama || c.tramaEn || '';
                    const daTradurre = !!testo && (!c.trama || !sembraItaliano_(c.trama));
                    if (tramaEl && testo) tramaEl.textContent = testo;
                    if (tramaEl && daTradurre) {
                        traduciLungoSugg_(testo).then(function(t) {
                            if (gen !== suggGen_) return;
                            const e2 = document.getElementById('suggFilmTrama' + i);
                            if (e2 && t) e2.textContent = t;
                        }).catch(function() {});
                    }
                    getDettaglioCinemaTMDBSB_(c.id).then(function(d) {
                        if (!d || gen !== suggGen_) return;
                        const metaEl = document.getElementById('suggFilmMeta' + i);
                        if (metaEl && d.generi) {
                            metaEl.textContent = [c.anno || '', d.generi, (c.voto !== null && c.voto !== undefined) ? '⭐ ' + c.voto : ''].filter(Boolean).join(' · ');
                        }
                        const e3 = document.getElementById('suggFilmTrama' + i);
                        if (e3 && !e3.textContent && d.trama) e3.textContent = d.trama;
                    }).catch(function() {});
                });
            };
            completa(0, primi.length);
            const dettagli = document.getElementById('suggFilmAltri');
            if (dettagli) dettagli.addEventListener('toggle', function() { if (dettagli.open) completa(primi.length, tutti.length); });
        }

        function renderListCinema() {
            const tbodyDaVedere = document.getElementById('cinemaTableBodyDaVedere');
            const tbodyStreaming = document.getElementById('cinemaTableBodyStreaming');
            const tbodyVistiSala = document.getElementById('cinemaTableBodyVistiSala');
            const tbodyVistiStreaming = document.getElementById('cinemaTableBodyVistiStreaming');
            if (!tbodyDaVedere || !tbodyStreaming || !tbodyVistiSala || !tbodyVistiStreaming) return;
            tbodyDaVedere.innerHTML = '';
            tbodyStreaming.innerHTML = '';
            tbodyVistiSala.innerHTML = '';
            tbodyVistiStreaming.innerHTML = '';

            const termineRicerca = (currentSearchCinema || '').toLowerCase();
            let filtered = cinemaList.filter(item => item && (item.titolo || '').toLowerCase().includes(termineRicerca));

            // Richiesta 66: filtro per piattaforma (menu costruito dalla lista)
            currentFilterPiattaformaCinema = aggiornaMenuPiattaforme_('filterPiattaformaCinema', cinemaList, currentFilterPiattaformaCinema) || 'all';
            filtered = filtered.filter(item => passaFiltroPiattaforma_(item, currentFilterPiattaformaCinema));

            // Filtro generi: un film passa se ha ALMENO UNO dei generi selezionati
            // (il campo "generi" è una stringa tipo "Azione, Fantascienza").
            if (selectedGenresCinema.length > 0) {
                filtered = filtered.filter(item => {
                    if (!item.generi) return false;
                    const generiFilm = item.generi.split(',').map(g => g.trim());
                    return selectedGenresCinema.some(g => generiFilm.includes(g));
                });
            }

            // I film in streaming sono film veri: da visti restano archiviati
            const daVedereTutti = filtered.filter(item => item.visione !== 'Sì');
            const vistiTutti = filtered.filter(item => item.visione === 'Sì');

            const daVedereCinema = daVedereTutti.filter(item => !item.streaming);
            const daVedereStreaming = daVedereTutti.filter(item => item.streaming);
            const vistiSala = vistiTutti.filter(item => !item.streaming);
            const vistiStreaming = vistiTutti.filter(item => item.streaming);

            // Film al cinema: ordinati per data di uscita crescente (dalla più vicina
            // alla più lontana). Quelli senza data di uscita nota vanno in coda.
            daVedereCinema.sort((a, b) => {
                if (!a.dataUscita && !b.dataUscita) return (a.titolo || '').localeCompare(b.titolo || '');
                if (!a.dataUscita) return 1;
                if (!b.dataUscita) return -1;
                return a.dataUscita.localeCompare(b.dataUscita);
            });

            // Film in streaming: data di uscita più recente in alto, a scendere.
            // Quelli senza data di uscita nota vanno in coda.
            daVedereStreaming.sort((a, b) => {
                if (!a.dataUscita && !b.dataUscita) return (a.titolo || '').localeCompare(b.titolo || '');
                if (!a.dataUscita) return 1;
                if (!b.dataUscita) return -1;
                return b.dataUscita.localeCompare(a.dataUscita);
            });
			
            // "Visti" ordinati per data di visione decrescente (i più recenti in cima).
            // Stesso ordinamento per sala e streaming (pannelli separati).
            vistiSala.sort((a, b) => {
                if (!a.dataVisione && !b.dataVisione) return (a.titolo || '').localeCompare(b.titolo || '');
                if (!a.dataVisione) return 1;
                if (!b.dataVisione) return -1;
                return b.dataVisione.localeCompare(a.dataVisione);
            });
            vistiStreaming.sort((a, b) => {
                if (!a.dataVisione && !b.dataVisione) return (a.titolo || '').localeCompare(b.titolo || '');
                if (!a.dataVisione) return 1;
                if (!b.dataVisione) return -1;
                return b.dataVisione.localeCompare(a.dataVisione);
            });

            // Contatori del banner in alto: sempre indipendenti dallo switch
            // (danno il quadro completo a colpo d'occhio)
            // Richiesta 95: totale grande e sotto quanti in sala e quanti in streaming
            const dettaglioContatore = function(sala, streaming) {
                return '<span>🎬 ' + sala + ' in sala</span><span>📺 ' + streaming + ' in streaming</span>';
            };
            document.getElementById('statCinemaDaVedere').innerText = daVedereCinema.length + daVedereStreaming.length;
            document.getElementById('statCinemaDaVedereDettaglio').innerHTML = dettaglioContatore(daVedereCinema.length, daVedereStreaming.length);
            document.getElementById('statCinemaVisti').innerText = vistiSala.length + vistiStreaming.length;
            document.getElementById('statCinemaVistiDettaglio').innerHTML = dettaglioContatore(vistiSala.length, vistiStreaming.length);

            // Richiesta 79: ⬇️ Esporta usa le righe mostrate, nell'ordine dei pannelli
            listeEsportabili_.cinema = daVedereCinema.concat(daVedereStreaming, vistiSala, vistiStreaming);
            aggiornaSchedaOpera_('cinema'); // Richiesta 83: ridisegna la scheda dell'opera se è aperta

            // I pannelli degli slider vengono popolati tutti: gli switch si
            // limitano a far scorrere i track, senza ricostruire nulla.
            daVedereCinema.forEach(item => tbodyDaVedere.appendChild(costruisciRigaCinema_(item, false)));
            daVedereStreaming.forEach(item => tbodyStreaming.appendChild(costruisciRigaCinema_(item, false)));
            vistiSala.forEach(item => tbodyVistiSala.appendChild(costruisciRigaCinema_(item, true)));
            vistiStreaming.forEach(item => tbodyVistiStreaming.appendChild(costruisciRigaCinema_(item, true)));

            document.getElementById('cinemaEmptyDaVedere').style.display = daVedereCinema.length === 0 ? 'block' : 'none';
            document.getElementById('cinemaEmptyStreaming').style.display = daVedereStreaming.length === 0 ? 'block' : 'none';
            document.getElementById('cinemaEmptyVistiSala').style.display = vistiSala.length === 0 ? 'block' : 'none';
            document.getElementById('cinemaEmptyVistiStreaming').style.display = vistiStreaming.length === 0 ? 'block' : 'none';

            // Contatori nelle testate dei due widget (pannello attivo)
            const isStreamingMode = currentFilterModalitaCinema === 'streaming';
            const countDaVedereEl = document.getElementById('cinemaWidgetDaVedereCount');
            if (countDaVedereEl) {
                const n = isStreamingMode ? daVedereStreaming.length : daVedereCinema.length;
                countDaVedereEl.textContent = n + (n === 1 ? ' film' : ' film');
            }
            const isStreamingModeVisti = currentFilterModalitaCinemaVisti === 'streaming';
            const countVistiEl = document.getElementById('cinemaWidgetVistiCount');
            if (countVistiEl) {
                const n = isStreamingModeVisti ? vistiStreaming.length : vistiSala.length;
                countVistiEl.textContent = n + ' film';
            }

            const mostrati = (isStreamingMode ? daVedereStreaming.length : daVedereCinema.length)
                + (isStreamingModeVisti ? vistiStreaming.length : vistiSala.length);
            document.getElementById('countCinema').textContent = mostrati + ' di ' + cinemaList.length + ' film';

            aggiornaTestataWidgetDaVedere_();
            aggiornaTestataWidgetVisti_();

            // Altezza massima delle aree scorrevoli (5 righe, 15 storico) e altezze
            // degli slider: ricalcolate a ogni render perché dipendono dalle righe.
            applicaScrollCinema_(document.getElementById('cinemaScrollDaVedere'));
            applicaScrollCinema_(document.getElementById('cinemaScrollStreaming'));
            applicaScrollCinema_(document.getElementById('cinemaScrollVistiSala'), CINEMA_MAX_RIGHE_VISTI);
            applicaScrollCinema_(document.getElementById('cinemaScrollVistiStreaming'), CINEMA_MAX_RIGHE_VISTI);
            aggiornaAltezzaSliderCinema_();
            aggiornaAltezzaSliderCinemaVisti_();
        }

        // ----------------------------------------------------------
        //   Widget "Da Vedere": scorrimento a 5 righe e slider sala/streaming
        // ----------------------------------------------------------

        // Righe visibili senza scorrere: 5 nel widget "Da Vedere", 15 nello storico "Visti"
        const CINEMA_MAX_RIGHE_VISIBILI = 5;
        const CINEMA_MAX_RIGHE_VISTI = 15;
        // Da telefono le righe sono schede (Richiesta 47): 3 in "Da Vedere", 5 in "Visti"
        const CINEMA_MAX_SCHEDE_VISIBILI = 3;
        const CINEMA_MAX_SCHEDE_VISTI = 5;

        // Limita l'area scorrevole all'altezza reale di intestazione + prime N righe.
        // Con N film o meno la tabella resta libera di occupare l'altezza che le serve.
        function applicaScrollCinema_(scrollEl, maxRighe) {
            if (!scrollEl) return;
            // Sotto i 768px le righe diventano schede (css "LISTE A SCHEDE"): meno elementi
            // visibili e altezza misurata dalla posizione della prima scheda nascosta,
            // perché tra le schede c'è un margine che offsetHeight non conta.
            const schede = window.matchMedia('(max-width: 768px)').matches;
            const limite = schede
                ? (maxRighe === CINEMA_MAX_RIGHE_VISTI ? CINEMA_MAX_SCHEDE_VISTI : CINEMA_MAX_SCHEDE_VISIBILI)
                : (maxRighe || CINEMA_MAX_RIGHE_VISIBILI);
            const righe = scrollEl.querySelectorAll('tbody tr');
            if (righe.length <= limite) {
                scrollEl.style.maxHeight = '';
                return;
            }
            if (schede) {
                const altezzaSchede = righe[limite].getBoundingClientRect().top - scrollEl.getBoundingClientRect().top + scrollEl.scrollTop;
                // Widget chiuso o vista non a schermo: misura nulla, meglio nessun limite
                scrollEl.style.maxHeight = altezzaSchede > 0 ? altezzaSchede + 'px' : '';
                return;
            }
            const thead = scrollEl.querySelector('thead');
            let altezza = thead ? thead.offsetHeight : 0;
            for (let i = 0; i < limite; i++) altezza += righe[i].offsetHeight;
            scrollEl.style.maxHeight = altezza + 'px';
        }

        // Allinea la pillola dello switch al segmento attivo. I due segmenti hanno
        // larghezze diverse, quindi posizione e larghezza vanno misurate: le passo
        // alla pseudo-classe ::before come variabili CSS.
        let pillolaSwitchCinemaInizializzata = false;
        function aggiornaPillolaSwitchCinema_() {
            const sw = document.getElementById('cinemaModeSwitch');
            if (!sw) return;
            const attivo = sw.querySelector('.cinema-mode-opt.active');
            if (!attivo) return;

            const rettSwitch = sw.getBoundingClientRect();
            const rettAttivo = attivo.getBoundingClientRect();
            // Se la view Cinema non è a schermo le misure valgono 0: lascio l'ultima buona
            if (!rettAttivo.width) return;

            // `left: 0` su un elemento assoluto parte dal bordo interno (padding edge)
            // del contenitore, mentre le rect partono dal bordo esterno: tolgo il bordo.
            const bordoSx = parseFloat(getComputedStyle(sw).borderLeftWidth) || 0;

            if (!pillolaSwitchCinemaInizializzata) {
                pillolaSwitchCinemaInizializzata = true;
                sw.classList.add('senza-transizione');
                requestAnimationFrame(function() {
                    requestAnimationFrame(function() { sw.classList.remove('senza-transizione'); });
                });
            }

            sw.style.setProperty('--pill-x', (rettAttivo.left - rettSwitch.left - bordoSx) + 'px');
            sw.style.setProperty('--pill-w', rettAttivo.width + 'px');
        }

        // Il track dello slider è alto quanto il pannello più alto: fisso a mano
        // l'altezza della viewport su quella del pannello attivo, così la
        // transizione di scorrimento accompagna anche il cambio di altezza.
        function aggiornaAltezzaSliderCinema_() {
            const viewport = document.getElementById('cinemaSliderViewport');
            if (!viewport) return;
            const paneAttivo = document.getElementById(
                currentFilterModalitaCinema === 'streaming' ? 'cinemaPaneStreaming' : 'cinemaPaneCinema'
            );
            if (!paneAttivo) return;
            const altezza = paneAttivo.offsetHeight;
            // Se la view Cinema non è a schermo la misura vale 0: meglio lasciare
            // l'altezza automatica che congelare la viewport a zero.
            viewport.style.height = altezza > 0 ? altezza + 'px' : '';
        }

        // Titolo, sottotitolo e stato del pulsantino di switch nella testata
        function aggiornaTestataWidgetDaVedere_() {
            const isStreaming = currentFilterModalitaCinema === 'streaming';

            const titoloEl = document.getElementById('cinemaWidgetDaVedereTitolo');
            if (titoloEl) titoloEl.innerText = isStreaming ? '📺 Da Vedere in Streaming' : '🎯 Da Vedere al Cinema';

            const subEl = document.getElementById('cinemaWidgetDaVedereSub');
            if (subEl) {
                subEl.innerText = isStreaming
                    ? 'I film da recuperare in streaming, dal più recente.'
                    : "I film che ti aspettano in sala, dal più vicino all'uscita.";
            }

            const switchEl = document.getElementById('cinemaModeSwitch');
            if (switchEl) {
                switchEl.setAttribute('data-modalita', currentFilterModalitaCinema);
                switchEl.querySelectorAll('.cinema-mode-opt').forEach(function(btn) {
                    btn.classList.toggle('active', btn.getAttribute('data-modalita') === currentFilterModalitaCinema);
                });
                aggiornaPillolaSwitchCinema_();
            }

            const track = document.getElementById('cinemaSliderTrack');
            if (track) track.setAttribute('data-modalita', currentFilterModalitaCinema);

            const paneCinema = document.getElementById('cinemaPaneCinema');
            const paneStreaming = document.getElementById('cinemaPaneStreaming');
            if (paneCinema) paneCinema.inert = isStreaming;
            if (paneStreaming) paneStreaming.inert = !isStreaming;
        }

        function costruisciRigaCinema_(item, isVisto) {
            const tr = document.createElement('tr');
            const safeTitle = (item.titolo || '').replace(/'/g, "\\'").replace(/"/g, '\\"');
            const isStreaming = !!item.streaming;

            let posterHTML = '';
            if (item.immagine && item.immagine.trim() !== '') {
                const safeImgUrl = item.immagine.trim().replace(/'/g, "\\'");
                posterHTML = `<img src="${safeImgUrl}" class="cinema-poster" alt="Locandina" onclick="apriLightbox('${safeImgUrl}')">`;
            } else {
                posterHTML = `<div class="cinema-poster"></div>`;
            }

            // Marcatore "S" a inizio riga per riconoscere i film visti/da vedere in streaming
            const badgeStreaming = isStreaming
                ? `<span class="cinema-badge-streaming" title="Film in streaming">S</span>`
                : '';

            // Generi sotto al titolo, come nelle altre viste (l'overlay ℹ️ resta per la trama)
            const generiCinemaHTML = (item.generi && item.generi.trim() !== '')
                ? `<div class="genre-tags-list" style="color: var(--primary);">🎭 ${item.generi}</div>`
                : '';

            const titoloCol = `
                <td class="td-titolo">
                    <div style="display:flex; align-items:center; gap:10px;">
                        ${badgeStreaming}
                        ${posterHTML}
                        <div style="display: flex; flex-direction: column; gap: 3px;">
                            <span class="media-title">${item.titolo || 'Senza Titolo'}</span>
                            ${htmlPiattaforme_(item.piattaforme)}
                            ${generiCinemaHTML}
                        </div>
                    </div>
                </td>`;

            const dataUscitaCol = `<td data-label="Data uscita" style="color:var(--text-muted); font-size:13px; font-family:'Courier New', monospace;">${formattaDataItalianaCinema_(item.dataUscita)}</td>`;
            const dataVisioneCol = `<td data-label="Data visione"><span class="cinema-data-visione" onclick="modificaDataVisioneCinemaLista('${safeTitle}')" title="Clicca per correggere la data">${formattaDataItalianaCinema_(item.dataVisione)}</span></td>`;

            let visioneBtn;
            visioneBtn = isVisto
                ? `<button class="cinema-visione-btn visto" onclick="toggleVisioneCinemaLista('${safeTitle}', false)" title="Segna come da vedere">✅ Visto</button>`
                : `<button class="cinema-visione-btn da-vedere" onclick="toggleVisioneCinemaLista('${safeTitle}', true)" title="Segna come visto">☐ Da vedere</button>`;

                        const streamingBtn = (!isStreaming && !isVisto)
                ? `<button class="action-icon-btn" onclick="trasformaCinemaInStreamingLista('${safeTitle}')" title="Sposta tra i film da vedere in streaming">📺</button>`
                : '';

            const infoBtn = (item.trama || item.generi)
                ? `<button class="action-icon-btn info-azioni" onclick="mostraDettaglioCinemaLista_('${safeTitle}')" title="Trama e generi">ℹ️</button>`
                : '';

            const trashDisabled = isVisto ? 'disabled title="Non puoi eliminare un film già visto"' : `onclick="eliminaCinemaLista('${safeTitle}')" title="Elimina film"`;

            tr.innerHTML = `
                ${titoloCol}
                ${isVisto ? dataVisioneCol : dataUscitaCol}
                <td style="text-align:center;" data-label="Visione">${visioneBtn}</td>
                <td class="td-azioni" style="text-align:center;">
                    ${infoBtn}
                    <button class="action-icon-btn" onclick="condividiOpera('cinema', '${safeTitle}')" title="Condividi la scheda">📤</button>
                    ${streamingBtn}
                    <button class="action-icon-btn" onclick="suggCinema_('${safeTitle}')" title="Potrebbero piacerti anche">💡</button>
                    <button class="action-icon-btn btn-elimina" ${trashDisabled}>🗑️</button>
                </td>
            `;
            return tr;
        }

        // Mostra trama e generi di un film già salvato (dati letti da TMDB al
        // momento dell'aggiunta, nessuna chiamata di rete: sono già in cinemaList).
        function mostraDettaglioCinemaLista_(titolo) {
            const item = cinemaList.find(x => x.titolo === titolo);
            if (!item) return;

            let overlay = document.getElementById('cinemaInfoOverlay');
            if (!overlay) {
                overlay = document.createElement('div');
                overlay.id = 'cinemaInfoOverlay';
                overlay.style = `
                    position: fixed; top: 0; left: 0; width: 100%; height: 100%;
                    background: rgba(5, 5, 7, 0.85); backdrop-filter: blur(4px);
                    display: flex; align-items: center; justify-content: center;
                    z-index: 10000; opacity: 0; transition: opacity 0.25s ease; pointer-events: none;
                `;
                const content = document.createElement('div');
                content.id = 'cinemaInfoContent';
                content.style = `
                    background: var(--surface-solid, #14162a); border: 1px solid var(--border-color, #262a42);
                    border-radius: 12px; padding: 24px; max-width: 500px; width: 90%;
                    box-shadow: 0 20px 40px rgba(0,0,0,0.6), 0 0 20px rgba(0,0,0,0.3);
                    position: relative; transform: scale(0.9);
                    transition: transform 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275);
                `;
                content.innerHTML = `
                    <button id="closeCinemaInfoBtn" style="position: absolute; top: 14px; right: 16px; background: none; border: none; color: var(--text-muted, #8890ab); font-size: 20px; cursor: pointer;">✕</button>
                    <h3 id="cinemaInfoTitle" style="margin-top: 0; margin-bottom: 10px; color: var(--text, #f2f3fa); font-size: 18px; font-weight: 600; padding-right: 24px; border-bottom: 1px solid var(--border-color, #262a42); padding-bottom: 10px;"></h3>
                    <div id="cinemaInfoGeneri" style="color: var(--primary, #7c6cff); font-size: 13px; margin-bottom: 10px;"></div>
                    <div id="cinemaInfoBody" style="color: var(--text, #f2f3fa); font-size: 14px; line-height: 1.6; max-height: 250px; overflow-y: auto; white-space: pre-line; padding-right: 5px;"></div>
                `;
                overlay.appendChild(content);
                document.body.appendChild(overlay);
                document.getElementById('closeCinemaInfoBtn').onclick = chiudiDettaglioCinemaLista_;
                overlay.onclick = function(e) { if (e.target === overlay) chiudiDettaglioCinemaLista_(); };
            }

            document.getElementById('cinemaInfoTitle').innerText = item.titolo || '';
            document.getElementById('cinemaInfoGeneri').innerText = item.generi ? ('🏷️ ' + item.generi) : '';
            document.getElementById('cinemaInfoBody').innerText = item.trama || 'Nessuna trama disponibile per questo film.';

            overlay.style.pointerEvents = 'auto';
            overlay.style.opacity = '1';
            finestraInCima_(overlay); // Richiesta 91
            document.getElementById('cinemaInfoContent').style.transform = 'scale(1)';
        }

        function chiudiDettaglioCinemaLista_() {
            const overlay = document.getElementById('cinemaInfoOverlay');
            const content = document.getElementById('cinemaInfoContent');
            if (overlay && content) {
                overlay.style.opacity = '0';
                overlay.style.pointerEvents = 'none';
                content.style.transform = 'scale(0.9)';
            }
        }

        // Attiva/disattiva il flag Visione direttamente dalla lista. Quando si segna un
        // film come visto, chiede la data di visione (quella riportata sul biglietto).
        async function toggleVisioneCinemaLista(titolo, nuovoStato) {
            const item = cinemaList.find(x => x.titolo === titolo);
            if (!item) return;

            let dataVisioneISO = item.dataVisione || '';
            let bigliettiDaUsare = 0; // Richiesta 84: biglietti della The Space card

            if (nuovoStato) {
                const domanda = item.streaming
                    ? 'Quando hai visto "' + titolo + '" in streaming? (GG/MM/AAAA):'
                    : 'Inserisci la data in cui hai visto "' + titolo + '" (dal biglietto), formato GG/MM/AAAA:';
                const inputData = prompt(domanda, formattaDataItalianaCinema_(item.dataVisione) !== '-' ? formattaDataItalianaCinema_(item.dataVisione) : '');
                if (inputData === null) return; // Annullato dall'utente
                const parsed = parseDataItalianaCinema_(inputData);
                if (!parsed) {
                    alert('⚠️ Formato data non valido. Usa il formato GG/MM/AAAA (es. 15/03/2024).');
                    return;
                }
                dataVisioneISO = parsed;

                // Richiesta 84: film al cinema e carta salvata → quanti biglietti hai usato?
                if (!item.streaming) {
                    const carta = await assicuraCartaTheSpace_();
                    if (carta) {
                        const scelta = await chiediBigliettiUsati_(item);
                        if (scelta === null) return; // annullato: il film resta da vedere
                        bigliettiDaUsare = scelta;
                    }
                }
            }

            toggleVisioneCinemaSB_(titolo, nuovoStato, dataVisioneISO)
                .then(async function(res) {
                    item.visione = nuovoStato ? 'Sì' : 'No';
                    if (nuovoStato) item.dataVisione = dataVisioneISO;
                    // Richiesta 84: scala i biglietti, o li restituisce se il film torna da vedere
                    let notaBiglietti = '';
                    try {
                        if (nuovoStato && bigliettiDaUsare > 0) {
                            const usati = await usaBigliettiTheSpace_(titolo, bigliettiDaUsare);
                            item.bigliettiCard = usati;
                            if (usati > 0) notaBiglietti = ' · 🎟️ ' + usati + (usati === 1 ? ' biglietto usato' : ' biglietti usati') + ', ne restano ' + cartaTheSpace_.biglietti;
                        } else if (!nuovoStato && item.bigliettiCard > 0) {
                            const resi = await restituisciBigliettiTheSpace_(titolo, item.bigliettiCard);
                            item.bigliettiCard = 0;
                            if (resi > 0) notaBiglietti = ' · 🎟️ ' + resi + (resi === 1 ? ' biglietto tornato' : ' biglietti tornati') + ' sulla carta';
                        }
                    } catch (errBiglietti) {
                        console.error('Biglietti The Space card:', errBiglietti);
                        notaBiglietti = ' · ⚠️ biglietti della carta non aggiornati: correggili dal riquadro 🎟️';
                    }
                    renderListCinema();
                    showToast((nuovoStato ? (item.streaming ? '📺 Film visto in streaming' : '🎬 Film segnato come visto') : 'Film rimesso tra i "Da vedere"') + notaBiglietti, 'success');
                })
                .catch(function(err) {
                    console.error('Errore aggiornamento visione Cinema: ', err);
                    alert('❌ ' + (err && err.message ? err.message : 'Errore durante l\'aggiornamento dello stato di visione.'));
                });
        }

                // Sposta un film "da vedere al cinema" tra i film in streaming
        function trasformaCinemaInStreamingLista(titolo) {
            if (!confirm('Spostare "' + titolo + '" tra i film da vedere in streaming?\n\nUscirà dalla lista "Al cinema" e finirà nella lista streaming.')) return;

            trasformaCinemaInStreamingSB_(titolo)
                .then(function(data) {
                    cinemaList = data || [];
                    renderListCinema();
                    showToast('📺 Film spostato tra lo streaming', 'success');
                })
                .catch(function(err) {
                    console.error('Errore trasformazione in streaming Cinema: ', err);
                    alert('❌ ' + (err && err.message ? err.message : 'Errore durante lo spostamento in streaming.'));
                });
        }

        // Imposta la modalità del widget "Da Vedere" (cinema / streaming).
        // Il cambio di data-modalita su track e switch fa partire da solo lo
        // scorrimento orizzontale: qui basta rigenerare le liste e le altezze.
        function impostaModalitaCinema_(valore, riRenderizza) {
            const modalita = valore === 'streaming' ? 'streaming' : 'cinema';
            if (modalita === currentFilterModalitaCinema && riRenderizza === false) return;
            currentFilterModalitaCinema = modalita;

            if (riRenderizza !== false) {
                renderListCinema(); // aggiorna anche testata, switch, track e altezze
            } else {
                aggiornaTestataWidgetDaVedere_();
                aggiornaAltezzaSliderCinema_();
            }

            // Se il widget era chiuso lo apro: cliccare lo switch senza vedere
            // il risultato sarebbe disorientante.
            const widget = document.getElementById('cinemaWidgetDaVedere');
            if (widget && widget.classList.contains('collapsed')) toggleStatsWidget('cinemaWidgetDaVedere');
        }

        // Imposta la modalità del widget "Visti" (cinema / streaming).
        // Stesso meccanismo dello slider "Da Vedere", con stato indipendente.
        function impostaModalitaCinemaVisti_(valore, riRenderizza) {
            const modalita = valore === 'streaming' ? 'streaming' : 'cinema';
            if (modalita === currentFilterModalitaCinemaVisti && riRenderizza === false) return;
            currentFilterModalitaCinemaVisti = modalita;

            if (riRenderizza !== false) {
                renderListCinema(); // aggiorna anche testata, switch, track e altezze
            } else {
                aggiornaTestataWidgetVisti_();
                aggiornaAltezzaSliderCinemaVisti_();
            }

            const widgetVisti = document.getElementById('cinemaWidgetVisti');
            if (widgetVisti && widgetVisti.classList.contains('collapsed')) toggleStatsWidget('cinemaWidgetVisti');
        }

        // Titolo, sottotitolo e stato del pulsantino di switch nella testata Visti
        function aggiornaTestataWidgetVisti_() {
            const isStreaming = currentFilterModalitaCinemaVisti === 'streaming';

            const subEl = document.getElementById('cinemaWidgetVistiSub');
            if (subEl) {
                subEl.innerText = isStreaming
                    ? 'Lo storico dei film già visti in streaming, dal più recente.'
                    : 'Lo storico dei film già visti in sala, dal più recente.';
            }

            const switchEl = document.getElementById('cinemaModeSwitchVisti');
            if (switchEl) {
                switchEl.setAttribute('data-modalita', currentFilterModalitaCinemaVisti);
                switchEl.querySelectorAll('.cinema-mode-opt').forEach(function(btn) {
                    btn.classList.toggle('active', btn.getAttribute('data-modalita') === currentFilterModalitaCinemaVisti);
                });
                aggiornaPillolaSwitchCinemaVisti_();
            }

            const track = document.getElementById('cinemaSliderTrackVisti');
            if (track) track.setAttribute('data-modalita', currentFilterModalitaCinemaVisti);

            const paneCinema = document.getElementById('cinemaPaneVistiSala');
            const paneStreaming = document.getElementById('cinemaPaneVistiStreaming');
            if (paneCinema) paneCinema.inert = isStreaming;
            if (paneStreaming) paneStreaming.inert = !isStreaming;
        }

        // Allinea la pillola dello switch Visti al segmento attivo (stessa
        // tecnica dello switch Da Vedere, con flag dedicato per il primo giro)
        let pillolaSwitchCinemaVistiInizializzata = false;
        function aggiornaPillolaSwitchCinemaVisti_() {
            const sw = document.getElementById('cinemaModeSwitchVisti');
            if (!sw) return;
            const attivo = sw.querySelector('.cinema-mode-opt.active');
            if (!attivo) return;

            const rettSwitch = sw.getBoundingClientRect();
            const rettAttivo = attivo.getBoundingClientRect();
            if (!rettAttivo.width) return;

            const bordoSx = parseFloat(getComputedStyle(sw).borderLeftWidth) || 0;

            if (!pillolaSwitchCinemaVistiInizializzata) {
                pillolaSwitchCinemaVistiInizializzata = true;
                sw.classList.add('senza-transizione');
                requestAnimationFrame(function() {
                    requestAnimationFrame(function() { sw.classList.remove('senza-transizione'); });
                });
            }

            sw.style.setProperty('--pill-x', (rettAttivo.left - rettSwitch.left - bordoSx) + 'px');
            sw.style.setProperty('--pill-w', rettAttivo.width + 'px');
        }

        // Il track dello slider Visti è alto quanto il pannello più alto
        function aggiornaAltezzaSliderCinemaVisti_() {
            const viewport = document.getElementById('cinemaSliderViewportVisti');
            if (!viewport) return;
            const paneAttivo = document.getElementById(
                currentFilterModalitaCinemaVisti === 'streaming' ? 'cinemaPaneVistiStreaming' : 'cinemaPaneVistiSala'
            );
            if (!paneAttivo) return;
            const altezza = paneAttivo.offsetHeight;
            viewport.style.height = altezza > 0 ? altezza + 'px' : '';
        }

        function resetFiltriCinema() {
            currentSearchCinema = '';
            const searchEl = document.getElementById('searchInpCinema');
            if (searchEl) searchEl.value = '';
            selectedGenresCinema = [];
            currentFilterPiattaformaCinema = 'all';
            document.querySelectorAll('.cinema-filter-genre-cb:checked').forEach(cb => cb.checked = false);
            const badgeCinemaGeneri = document.getElementById('badgeGenresCinemaCount');
            if (badgeCinemaGeneri) badgeCinemaGeneri.innerText = '0';
            impostaModalitaCinema_('cinema');
            impostaModalitaCinemaVisti_('cinema');
            showToast('Filtri Film azzerati', 'success');
        }

        // Corregge la data di visione di un film già segnato come visto
        function modificaDataVisioneCinemaLista(titolo) {
            const item = cinemaList.find(x => x.titolo === titolo);
            if (!item || item.visione !== 'Sì') return;

            const inputData = prompt('Correggi la data di visione di "' + titolo + '" (GG/MM/AAAA):', formattaDataItalianaCinema_(item.dataVisione) !== '-' ? formattaDataItalianaCinema_(item.dataVisione) : '');
            if (inputData === null) return;
            const parsed = parseDataItalianaCinema_(inputData);
            if (!parsed) {
                alert('⚠️ Formato data non valido. Usa il formato GG/MM/AAAA (es. 15/03/2024).');
                return;
            }

            modificaDataVisioneCinemaSB_(titolo, parsed)
                .then(function(res) {
                    item.dataVisione = parsed;
                    renderListCinema();
                    showToast('Data di visione aggiornata', 'success');
                })
                .catch(function(err) {
                    console.error('Errore modifica data visione Cinema: ', err);
                    alert('❌ Errore durante la modifica della data di visione.');
                });
        }

        // Elimina un film "da vedere" (il pulsante cestino è disabilitato per i film già visti)
        function eliminaCinemaLista(titolo) {
            if (!confirm("Eliminare definitivamente '" + titolo + "' dalla lista?")) return;

            eliminaCinemaSB_(titolo)
                .then(function(data) {
                    cinemaList = data || [];
                    renderListCinema();
                    showToast('Film eliminato', 'success');
                })
                .catch(function(err) {
                    console.error('Errore eliminazione Cinema: ', err);
                    alert('❌ ' + (err && err.message ? err.message : 'Errore durante l\'eliminazione del film.'));
                });
        }

        // Gestore ricerca testuale e filtri nella view Cinema
        document.addEventListener('DOMContentLoaded', function() {
            // 🗄️ Bottoncino "Apri Database" nella Home: recupera l'URL
            // dell'editor tabelle Supabase e lo imposta come href.
            const driveBtnEl = document.getElementById('driveShortcutBtn');
            if (driveBtnEl) {
                const matchProgetto = SUPABASE_URL.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/i);
                const projectRef = matchProgetto ? matchProgetto[1] : '';
                if (projectRef) driveBtnEl.href = 'https://supabase.com/dashboard/project/' + projectRef + '/editor';
                driveBtnEl.classList.remove('is-loading');
            }

            const searchCinemaEl = document.getElementById('searchInpCinema');
            if (searchCinemaEl) {
                searchCinemaEl.addEventListener('input', function() {
                    currentSearchCinema = this.value;
                    renderListCinema();
                });
            }

            // Richiesta 66: filtro per piattaforma
            const filtroPiattaformaCinemaEl = document.getElementById('filterPiattaformaCinema');
            if (filtroPiattaformaCinemaEl) {
                filtroPiattaformaCinemaEl.addEventListener('change', function() {
                    currentFilterPiattaformaCinema = this.value;
                    renderListCinema();
                });
            }

            const btnNuovoCinemaEl = document.getElementById('btnNuovoCinema');
            if (btnNuovoCinemaEl) {
                btnNuovoCinemaEl.onclick = function() { apriModaleNuovoCinema(); };
            }

            // Pulsantino di switch Sala / Streaming nella testata del widget "Da Vedere"
            document.querySelectorAll('#cinemaModeSwitch .cinema-mode-opt').forEach(function(btn) {
                btn.onclick = function(e) {
                    e.stopPropagation(); // non deve aprire/chiudere il widget
                    impostaModalitaCinema_(btn.getAttribute('data-modalita'));
                };
            });

            // Pulsantino di switch Sala / Streaming nella testata del widget "Visti"
            document.querySelectorAll('#cinemaModeSwitchVisti .cinema-mode-opt').forEach(function(btn) {
                btn.onclick = function(e) {
                    e.stopPropagation(); // non deve aprire/chiudere il widget
                    impostaModalitaCinemaVisti_(btn.getAttribute('data-modalita'));
                };
            });

            // Le altezze delle aree scorrevoli dipendono dalla larghezza disponibile
            // (i titoli lunghi vanno a capo): al resize vanno ricalcolate.
            let timerResizeCinema = null;
            window.addEventListener('resize', function() {
                if (!document.getElementById('cinemaTableBodyDaVedere')) return;
                clearTimeout(timerResizeCinema);
                timerResizeCinema = setTimeout(function() {
                    applicaScrollCinema_(document.getElementById('cinemaScrollDaVedere'));
                    applicaScrollCinema_(document.getElementById('cinemaScrollStreaming'));
                    applicaScrollCinema_(document.getElementById('cinemaScrollVistiSala'), CINEMA_MAX_RIGHE_VISTI);
                    applicaScrollCinema_(document.getElementById('cinemaScrollVistiStreaming'), CINEMA_MAX_RIGHE_VISTI);
                    aggiornaPillolaSwitchCinema_();
                    aggiornaPillolaSwitchCinemaVisti_();
                    aggiornaAltezzaSliderCinema_();
                    aggiornaAltezzaSliderCinemaVisti_();
                }, 150);
            });

            const btnResetCinemaEl = document.getElementById('btnResetFiltriCinema');
            if (btnResetCinemaEl) btnResetCinemaEl.onclick = resetFiltriCinema;
        });

        // ==========================================================
        // 🔎 Modale "Nuovo Film" — ricerca su TMDB per titolo, locandina
        // e data di uscita nelle sale italiane
        // ==========================================================
        let ultimoDettaglioCinemaTMDB = null;

        function apriModaleNuovoCinema() {
            document.getElementById('cinemaModalBody').innerHTML = `
                <div class="form-group">
                    <label>Titolo del film *</label>
                    <div style="display:flex; gap:6px;">
                        <input type="search" id="inpTitoloCinema" required style="flex:1;" placeholder="Es. Dune: Parte Due">
                        <button type="button" class="btn btn-cinema" style="padding:0 12px; white-space:nowrap;" onclick="cercaCandidatiCinema()" title="Cerca locandina, trama, generi e data di uscita su TMDB">🔎 Cerca</button>
                    </div>
                    <small style="color: var(--text-muted); display:block; margin-top:4px;">
                        Cerca il film per recuperare automaticamente locandina e data di uscita nelle sale italiane, oppure inserisci il titolo e salva manualmente.
                    </small>
                </div>
                <div class="form-group">
                    <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-weight:600;">
                        <input type="checkbox" id="chkStreamingCinema" style="width:auto; margin:0;">
                        <span>📺 Da vedere in streaming (non al cinema)</span>
                    </label>
                    <small style="color: var(--text-muted); display:block; margin-top:4px;">
                        I film in streaming sono film veri: restano archiviati tra i "Visti" con data e log, separati dalla sala con lo switch.
                    </small>
                </div>
                <div id="cinemaCandidatiWrapper"></div>
            `;
            document.getElementById('modalOverlayCinema').classList.add('active');
            setTimeout(function() {
                const inp = document.getElementById('inpTitoloCinema');
                if (inp) inp.focus();
            }, 50);
        }

        // ==========================================
        //   FASE 11/12 — GRUPPO TMDB (via Edge Function tmdb-proxy)
        //   La chiave segreta TMDB non tocca mai il browser: la funzione
        //   gira sui server Supabase e richiede un utente autenticato.
        // ==========================================

        async function cercaCandidatiCinemaTMDBSB_(query) {
            const { data, error } = await supabaseClient.functions.invoke('tmdb-proxy', {
                body: { action: 'search', query: query }
            });
            if (error) throw new Error('Impossibile contattare TMDB. Riprova più tardi.');
            if (data && data.error) throw new Error(data.error);
            return data || [];
        }

        async function getDettaglioCinemaTMDBSB_(id) {
            const { data, error } = await supabaseClient.functions.invoke('tmdb-proxy', {
                body: { action: 'detail', id: id }
            });
            if (error) throw new Error('Impossibile recuperare i dettagli da TMDB. Riprova più tardi.');
            if (data && data.error) throw new Error(data.error);
            return data;
        }

        function cercaCandidatiCinema() {
            const titolo = document.getElementById('inpTitoloCinema').value.trim();
            if (!titolo) {
                alert('Inserisci prima un titolo da cercare.');
                return;
            }

            const wrapper = document.getElementById('cinemaCandidatiWrapper');
            wrapper.innerHTML = `<p style="color: var(--warning); font-weight:600;">⏳ Ricerca su TMDB in corso...</p>`;

            cercaCandidatiCinemaTMDBSB_(titolo)
                .then(function(candidati) { renderCandidatiCinema_(candidati); })
                .catch(function(err) { renderErroreCinema_(err); });
        }

        function renderCandidatiCinema_(candidati) {
            const wrapper = document.getElementById('cinemaCandidatiWrapper');

            if (!candidati || candidati.length === 0) {
                wrapper.innerHTML = `<p style="color: var(--text-muted);">Nessun risultato trovato su TMDB per questo titolo. Puoi comunque salvare il film inserendo i dati manualmente.</p>` + costruisciFooterCinemaManuale_();
                agganciaFooterCinemaManuale_();
                return;
            }

            let grid = '<div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap:10px; margin-top:10px;">';
            candidati.forEach(function(c) {
                const safeImg = (c.immagine || '').replace(/'/g, "\\'");
                grid += `
                    <div class="cinema-candidato-card" style="cursor:pointer; border:1px solid var(--border-color); border-radius:8px; overflow:hidden; background: rgba(255,255,255,0.03);" onclick="selezionaCandidatoCinema_(${c.id}, '${(c.titolo || '').replace(/'/g, "\\'")}')">
                        <img src="${safeImg}" style="width:100%; height:150px; object-fit:cover; display:block; background:#222;">
                        <div style="padding:6px; font-size:11px; line-height:1.3; color: var(--text);">${c.titolo}${c.anno ? ' (' + c.anno + ')' : ''}</div>
                    </div>
                `;
            });
            grid += '</div>';
            wrapper.innerHTML = grid + costruisciFooterCinemaManuale_();
            agganciaFooterCinemaManuale_();
        }

        function costruisciFooterCinemaManuale_() {
            return `<div id="cinemaDettaglioPreview" style="margin-top:14px;"></div>`;
        }

        function agganciaFooterCinemaManuale_() {
            // Nessun listener extra necessario al momento: il salvataggio manuale
            // avviene tramite il pulsante nel piè di pagina del modale principale.
        }

        function selezionaCandidatoCinema_(id, titoloCandidato) {
            const preview = document.getElementById('cinemaDettaglioPreview');
            preview.innerHTML = `<p style="color: var(--warning); font-weight:600;">⏳ Recupero data di uscita nelle sale italiane...</p>`;

            getDettaglioCinemaTMDBSB_(id)
                .then(function(dettaglio) { renderDettaglioCinema_(dettaglio); })
                .catch(function(err) { renderErroreCinema_(err); });
        }

        function renderDettaglioCinema_(dettaglio) {
            ultimoDettaglioCinemaTMDB = dettaglio;
            document.getElementById('inpTitoloCinema').value = dettaglio.titolo || document.getElementById('inpTitoloCinema').value;

            const preview = document.getElementById('cinemaDettaglioPreview');
            const safeImg = (dettaglio.immagine || '').replace(/'/g, "\\'");
            const trama = dettaglio.trama || '';
            const tramaAnteprima = trama.length > 160 ? trama.substring(0, 160) + '…' : trama;
            preview.innerHTML = `
                <div style="display:flex; gap:14px; align-items:flex-start; border-top:1px solid var(--border-color); padding-top:14px;">
                    <img src="${safeImg}" style="width:90px; border-radius:8px; flex-shrink:0; background:#222;">
                    <div style="flex:1;">
                        <div style="font-weight:700; margin-bottom:6px;">${dettaglio.titolo || ''}</div>
                        <div style="font-size:13px; color: var(--text-muted); margin-bottom:6px;">
                            Uscita nelle sale italiane: <strong style="font-family:'Courier New', monospace;">${formattaDataItalianaCinema_(dettaglio.dataUscita)}</strong>
                        </div>
                        ${dettaglio.generi ? `<div style="font-size:12px; color: var(--text-muted); margin-bottom:6px;">🏷️ ${dettaglio.generi}</div>` : ''}
                        ${tramaAnteprima ? `<div style="font-size:12px; color: var(--text-muted); margin-bottom:12px; font-style:italic;">${tramaAnteprima}</div>` : ''}
                        <button type="button" class="btn btn-cinema" onclick="confermaSalvataggioCinema_()">✅ Salva questo film</button>
                    </div>
                </div>
            `;
        }

        function renderErroreCinema_(err) {
            console.error('Errore TMDB: ', err);
            const wrapper = document.getElementById('cinemaCandidatiWrapper');
            wrapper.innerHTML = `<p style="color: #ff6b6b;">${(err && err.message) ? err.message : 'Si è verificato un errore durante la comunicazione con TMDB.'}</p>`;
        }

        // Restituisce true se nella modale è spuntata l'opzione "streaming"
        function isStreamingCinemaSelezionato_() {
            const cb = document.getElementById('chkStreamingCinema');
            return !!(cb && cb.checked);
        }

        // Salvataggio a partire dal candidato TMDB confermato
        function confermaSalvataggioCinema_() {
            const titolo = document.getElementById('inpTitoloCinema').value.trim();
            if (!titolo) {
                alert('Il titolo non può essere vuoto.');
                return;
            }
            const dati = {
                titolo: titolo,
                dataUscita: (ultimoDettaglioCinemaTMDB && ultimoDettaglioCinemaTMDB.dataUscita) || '',
                immagine: (ultimoDettaglioCinemaTMDB && ultimoDettaglioCinemaTMDB.immagine) || '',
                trama: (ultimoDettaglioCinemaTMDB && ultimoDettaglioCinemaTMDB.trama) || '',
                generi: (ultimoDettaglioCinemaTMDB && ultimoDettaglioCinemaTMDB.generi) || '',
                tmdbId: (ultimoDettaglioCinemaTMDB && ultimoDettaglioCinemaTMDB.id) || null, // Richiesta 66
                streaming: isStreamingCinemaSelezionato_()
            };
            salvaNuovoCinema_(dati);
        }

        // Salvataggio manuale (senza passare da TMDB): usato se l'utente non trova
        // il film tra i candidati e vuole comunque aggiungerlo alla lista
        window.salvaCinemaManuale = function() {
            const titolo = document.getElementById('inpTitoloCinema').value.trim();
            if (!titolo) {
                alert('Inserisci un titolo prima di salvare.');
                return;
            }
            salvaNuovoCinema_({ titolo: titolo, dataUscita: '', immagine: '', streaming: isStreamingCinemaSelezionato_() });
        };

        // Richiesta 99: niente film doppi. Nel sito un film si riconosce dal titolo
        // (eliminare, segnare visto...), quindi due titoli uguali si confondono.
        function chiaveTitoloFilm_(titolo) {
            return String(titolo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        }

        function annoFilm_(dataUscita) {
            return parseInt(String(formattaDataCinemaISO_(dataUscita || '') || '').slice(0, 4)) || 0;
        }

        // null = si può salvare; { film } = c'è già; { film, nuovoTitolo } = è un
        // altro film con lo stesso titolo (es. un remake), da salvare con l'anno
        function trovaFilmDoppione_(lista, dati) {
            const film = (lista || []).filter(Boolean);
            const perId = dati.tmdbId ? film.find(function(f) { return String(f.tmdbId || '') === String(dati.tmdbId); }) : null;
            if (perId) return { film: perId, stesso: true };
            const chiave = chiaveTitoloFilm_(dati.titolo) || String(dati.titolo).trim();
            const uguale = function(f) { return (chiaveTitoloFilm_(f.titolo) || String(f.titolo).trim()) === chiave; };
            const perTitolo = film.find(uguale);
            if (!perTitolo) return null;
            const anno = annoFilm_(dati.dataUscita), annoLista = annoFilm_(perTitolo.dataUscita);
            const diverso = (dati.tmdbId && perTitolo.tmdbId) || (anno && annoLista && Math.abs(anno - annoLista) > 1);
            if (!diverso || !anno) return { film: perTitolo };
            const nuovoTitolo = dati.titolo + ' (' + anno + ')';
            const occupato = trovaFilmDoppione_(film, { titolo: nuovoTitolo });
            return occupato ? occupato : { film: perTitolo, nuovoTitolo: nuovoTitolo };
        }

        function avvisoFilmDoppio_(film, versoStreaming, stesso) {
            const visto = film.visione === 'Sì';
            const dove = visto
                ? 'tra i film visti ' + (film.streaming ? 'in streaming' : 'in sala')
                : 'tra i film da vedere ' + (film.streaming ? 'in streaming' : 'in sala');
            let testo = '"' + film.titolo + '" c\'è già: è ' + dove + '. Non l\'ho aggiunto di nuovo.';
            if (!visto && !film.streaming && versoStreaming) testo += '\n\nPer spostarlo in streaming usa il pulsante 📺 nella lista.';
            // stesso ID TMDB: è di sicuro lo stesso film
            return stesso ? testo : testo + '\n\nSe è un altro film con lo stesso titolo, aggiungi l\'anno nel titolo e salva di nuovo.';
        }

        let salvataggioCinemaInCorso_ = false;

        async function salvaNuovoCinema_(dati) {
            if (salvataggioCinemaInCorso_) return;
            salvataggioCinemaInCorso_ = true;
            try {
                // lista fresca: da 💡 o da una scheda condivisa può non essere ancora caricata
                const doppione = trovaFilmDoppione_(await getCinemaDataSB_(), dati);
                if (doppione && !doppione.nuovoTitolo) { alert(avvisoFilmDoppio_(doppione.film, dati.streaming, doppione.stesso)); return; }
                if (doppione) {
                    if (!confirm('Hai già un altro film che si chiama "' + doppione.film.titolo + '".\n\nSalvo questo come "' + doppione.nuovoTitolo + '"?')) return;
                    dati = Object.assign({}, dati, { titolo: doppione.nuovoTitolo });
                }
                await salvaFilmControllato_(dati);
            } catch (err) {
                console.error('Errore controllo doppioni Cinema: ', err);
                alert('❌ Errore durante il salvataggio del film.');
            } finally {
                salvataggioCinemaInCorso_ = false;
            }
        }

        function salvaFilmControllato_(dati) {
            const eraStreaming = !!dati.streaming;
            return addCinemaSB_(dati)
                .then(function(data) {
                    cinemaList = data || [];
                    setTimeout(aggiornaPiattaformeCinema_, 500); // Richiesta 66: piattaforme del film nuovo
                    ultimoDettaglioCinemaTMDB = null;
                    document.getElementById('modalOverlayCinema').classList.remove('active');
                    // Se ho appena salvato un film in streaming attivo il pannello
                    // corrispondente, altrimenti risulterebbe invisibile.
                    if (eraStreaming && currentFilterModalitaCinema === 'cinema') {
                        impostaModalitaCinema_('streaming');
                    } else {
                        renderListCinema();
                    }
                    showToast(eraStreaming ? '📺 Film in streaming aggiunto' : '🎬 Film aggiunto alla lista', 'success');
                })
                .catch(function(err) {
                    console.error('Errore salvataggio Cinema: ', err);
                    // 23505: il database ha già questo titolo (es. salvato da un altro dispositivo)
                    alert(err && err.code === '23505' ? '"' + dati.titolo + '" c\'è già nella tua lista. Non l\'ho aggiunto di nuovo.' : '❌ Errore durante il salvataggio del film.');
                });
        }



        // 📺 Piattaforme dei film (Richiesta 66), per tutti i film (scelta
        // dell'owner). I film salvati prima non hanno l'ID TMDB: si cerca con
        // titolo + anno di uscita (movie_match, solo abbinamenti sicuri). Chi non
        // si trova resta senza piattaforma e si riprova dopo 7 giorni.
        let currentFilterPiattaformaCinema = 'all';
        let aggiornamentoPiattaformeCinemaInCorso_ = false;

        async function salvaPiattaformeCinema_(item, campi) {
            const { error } = await supabaseClient.from('cinema').update(campi).eq('titolo', item.titolo);
            if (error) { console.error('Salvataggio piattaforme di "' + item.titolo + '": ' + error.message); return false; }
            return true;
        }

        async function aggiornaPiattaformeCinema_() {
            if (aggiornamentoPiattaformeCinemaInCorso_) return;
            const daFare = (cinemaList || []).filter(function(f) { return f && f.titolo && piattaformeDaAggiornare_(f); });
            if (daFare.length === 0) return;
            aggiornamentoPiattaformeCinemaInCorso_ = true;
            try {
                // 1) ID TMDB per i film che non ce l'hanno
                const senzaId = daFare.filter(function(f) { return !f.tmdbId; });
                for (let i = 0; i < senzaId.length; i += 20) {
                    const gruppo = senzaId.slice(i, i + 20);
                    const res = await supabaseClient.functions.invoke('tmdb-proxy', { body: {
                        action: 'movie_match',
                        film: gruppo.map(function(f) { return { titolo: f.titolo, anno: String(f.dataUscita || '').substring(0, 4) }; })
                    } });
                    if (res.error || !res.data || !Array.isArray(res.data.risultati)) { console.error('Abbinamento film non riuscito'); break; }
                    const adesso = new Date().toISOString();
                    for (let k = 0; k < gruppo.length; k++) {
                        const f = gruppo[k];
                        const r = res.data.risultati[k];
                        if (r && r.id) {
                            if (await salvaPiattaformeCinema_(f, { tmdb_id: r.id })) f.tmdbId = r.id;
                        } else if (await salvaPiattaformeCinema_(f, { piattaforme: [], piattaforme_agg: adesso })) {
                            // Non trovato con certezza: niente piattaforma, si riprova tra 7 giorni
                            f.piattaforme = [];
                            f.piattaformeAgg = adesso;
                        }
                    }
                }
                // 2) Piattaforme per i film con ID, a gruppi di 25
                const conId = daFare.filter(function(f) { return f.tmdbId && piattaformeDaAggiornare_(f); });
                for (let i = 0; i < conId.length; i += 25) {
                    const gruppo = conId.slice(i, i + 25);
                    let risultati;
                    try { risultati = await chiediPiattaforme_('movie', gruppo.map(function(f) { return f.tmdbId; })); }
                    catch (e) { console.error('Piattaforme film non aggiornate: ' + e); break; }
                    const adesso = new Date().toISOString();
                    for (let k = 0; k < gruppo.length; k++) {
                        const f = gruppo[k];
                        const p = risultati[f.tmdbId];
                        if (!Array.isArray(p)) continue;
                        if (await salvaPiattaformeCinema_(f, { piattaforme: p, piattaforme_agg: adesso })) {
                            f.piattaforme = p;
                            f.piattaformeAgg = adesso;
                        }
                    }
                    renderListCinema();
                }
            } finally {
                aggiornamentoPiattaformeCinemaInCorso_ = false;
            }
        }

        // ==================================================================
        // 🎬→📺 FILM NON PIÙ IN SALA (Richiesta 100)
        // Aprendo il Catalogo Film, se un film "da vedere in sala" è uscito da
        // almeno 30 giorni o risulta già su una piattaforma, si chiede se
        // spostarlo tra quelli in streaming. "Lascia in sala" richiede dopo altri
        // 30 giorni; chiudendo senza scegliere, alla prossima apertura del sito.
        // ==================================================================
        const GIORNI_IN_SALA_ = 30;
        const filmChiesti_ = new Set(); // già mostrati da quando la pagina è aperta

        function oggiLocaleISO_() {
            const d = new Date(), due = function(n) { return String(n).padStart(2, '0'); };
            return d.getFullYear() + '-' + due(d.getMonth() + 1) + '-' + due(d.getDate());
        }

        function piuGiorniISO_(iso, giorni) {
            const d = new Date(String(iso).slice(0, 10) + 'T00:00:00Z');
            d.setUTCDate(d.getUTCDate() + giorni);
            return d.toISOString().slice(0, 10);
        }

        // Perché proporre lo spostamento; '' = il film resta dov'è
        function motivoFilmScaduto_(f, oggi) {
            if (!f || f.visione === 'Sì' || f.streaming) return '';
            const uscita = String(f.dataUscita || '').slice(0, 10);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(uscita) || uscita > oggi) return '';
            if (f.salaChiediDal && f.salaChiediDal > oggi) return '';
            const piattaforme = nomiPiattaforme_(f.piattaforme);
            if (piattaforme) return 'È già su ' + piattaforme;
            const giorni = Math.round((Date.parse(oggi) - Date.parse(uscita)) / 86400000);
            return giorni >= GIORNI_IN_SALA_ ? 'Uscito da ' + giorni + ' giorni' : '';
        }

        function chiediFilmScaduti_() {
            const vista = document.getElementById('cinemaView');
            if (!vista || vista.style.display === 'none') return;
            if (document.querySelector('.modal-overlay.active')) return; // un'altra finestra è aperta: alla prossima
            const oggi = oggiLocaleISO_();
            const film = (cinemaList || []).filter(function(f) { return motivoFilmScaduto_(f, oggi) && !filmChiesti_.has(f.titolo); });
            if (film.length === 0) return;
            film.forEach(function(f) { filmChiesti_.add(f.titolo); });

            const box = overlayTheSpace_('filmScadutiOverlay');
            const chiudi = function() { box.classList.remove('active'); box.onclick = null; box.onkeydown = null; };
            box.innerHTML =
                '<div class="modal the-space-modale" role="dialog" aria-modal="true" aria-labelledby="filmScadutiTitolo">' +
                    '<div class="modal-header"><h2 id="filmScadutiTitolo">🎬 Ancora in sala?</h2><button type="button" class="close-modal" aria-label="Chiudi">&times;</button></div>' +
                    '<p class="the-space-domanda">' + (film.length === 1 ? 'Questo film potrebbe non essere più al cinema. Lo sposto' : 'Questi film potrebbero non essere più al cinema. Li sposto') + ' tra quelli da vedere in streaming?</p>' +
                    '<div class="film-scaduti">' + film.map(function(f, i) {
                        return '<div class="film-scaduto" data-i="' + i + '"><strong>' + escapeHtmlLog(f.titolo) + '</strong><span>' + escapeHtmlLog(motivoFilmScaduto_(f, oggi)) + '</span>' +
                            '<div class="film-scaduto-azioni"><button type="button" class="the-space-btn principale" data-fai="sposta">📺 In streaming</button>' +
                            '<button type="button" class="the-space-btn" data-fai="lascia">Lascia in sala</button></div></div>';
                    }).join('') + '</div>' +
                    '<p class="the-space-nota">Se lo lasci in sala te lo richiedo tra ' + GIORNI_IN_SALA_ + ' giorni.</p>' +
                    (film.length > 1 ? '<div class="the-space-azioni"><span></span><button type="button" class="the-space-btn" data-fai="tutti">📺 Sposta tutti</button></div>' : '') +
                    '<div class="the-space-stato" aria-live="polite"></div>' +
                '</div>';

            const righe = function() { return Array.from(box.querySelectorAll('.film-scaduto')); };
            const lavora = async function(scelte, fai) {
                const bottoni = box.querySelectorAll('[data-fai]');
                bottoni.forEach(function(b) { b.disabled = true; });
                box.querySelector('.the-space-stato').textContent = '';
                let fatti = 0;
                try {
                    for (const riga of scelte) {
                        const f = film[riga.dataset.i];
                        if (fai === 'sposta') {
                            cinemaList = (await trasformaCinemaInStreamingSB_(f.titolo)) || [];
                        } else {
                            const dal = piuGiorniISO_(oggi, GIORNI_IN_SALA_);
                            const { error } = await supabaseClient.from('cinema').update({ sala_chiedi_dal: dal }).eq('titolo', f.titolo);
                            if (error) throw error;
                            (cinemaList || []).forEach(function(x) { if (x && x.titolo === f.titolo) x.salaChiediDal = dal; });
                        }
                        riga.remove();
                        fatti++;
                    }
                } catch (err) {
                    console.error('Film non più in sala:', err);
                    box.querySelector('.the-space-stato').textContent = 'Non riesco a salvare. Controlla la connessione e riprova.';
                }
                bottoni.forEach(function(b) { b.disabled = false; });
                if (fatti > 0 && fai === 'sposta') {
                    renderListCinema();
                    showToast(fatti === 1 ? '📺 Film spostato tra lo streaming' : '📺 ' + fatti + ' film spostati tra lo streaming', 'success');
                }
                const restano = righe();
                const tutti = box.querySelector('[data-fai="tutti"]');
                if (tutti && restano.length < 2) tutti.parentElement.remove();
                if (restano.length === 0) chiudi();
                else restano[0].querySelector('button').focus();
            };
            box.querySelectorAll('[data-fai]').forEach(function(b) {
                b.onclick = function() {
                    if (b.dataset.fai === 'tutti') lavora(righe(), 'sposta');
                    else lavora([b.closest('.film-scaduto')], b.dataset.fai);
                };
            });
            box.querySelector('.close-modal').onclick = chiudi;
            box.onclick = function(e) { if (e.target === box) chiudi(); };
            box.onkeydown = function(e) { if (e.key === 'Escape') chiudi(); };
            box.classList.add('active');
            box.querySelector('.close-modal').focus();
        }

        // ==========================================
        //   🔔 TOAST DI CONFERMA (feedback azioni CRUD)
        // ==========================================