/**
 * A PDF shown in the app (2026-12-27, the owner: "pdf viewer bhi laga do"): every page drawn one under the other, pinch to zoom. It needs no
 * native part of its own: the web view the app already has draws it with pdf.js (Mozilla's PDF reader, a pinned version). The file itself
 * never leaves the phone: its bytes are put into the page; only the reader's code is loaded from the address below.
 */
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { colors } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';

const READER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/';

/** The page the web view opens: the reader, the file's bytes, and a canvas per page. */
export function pdfPage(base64: string): string {
  return `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=5, user-scalable=yes">
<style>html,body{margin:0;background:#1f1f23}canvas{display:block;width:100%;margin:0 0 10px;background:#fff}</style>
</head><body>
<script>
function tell(word){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(word)}
</script>
<script src="${READER}pdf.min.js" onerror="tell('error')"></script>
<script>
(function(){
  var lib=window.pdfjsLib||window['pdfjs-dist/build/pdf'];
  if(!lib){tell('error');return}
  var raw=atob('${base64}');var bytes=new Uint8Array(raw.length);
  for(var i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  // The reader's worker runs from a copy made here, so no web view refuses it as another site's script.
  fetch('${READER}pdf.worker.min.js').then(function(r){if(!r.ok)throw new Error('worker');return r.text()}).then(function(code){
  lib.GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
  return lib.getDocument({data:bytes}).promise;
  }).then(function(pdf){
    var width=document.body.clientWidth||360;var sharp=Math.min(3,(window.devicePixelRatio||1)*1.5);
    var next=function(n){
      if(n>pdf.numPages){tell('done');return}
      pdf.getPage(n).then(function(page){
        var first=page.getViewport({scale:1});var view=page.getViewport({scale:(width/first.width)*sharp});
        var canvas=document.createElement('canvas');canvas.width=view.width;canvas.height=view.height;
        document.body.appendChild(canvas);
        page.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise.then(function(){if(n===1)tell('shown');next(n+1)});
      });
    };
    next(1);
  }).catch(function(){tell('error')});
})();
</script></body></html>`;
}

export function PdfView({ base64, label }: { base64: string; label: string }) {
  const [state, setState] = useState<'loading' | 'shown' | 'error'>('loading');
  const html = useMemo(() => pdfPage(base64), [base64]);
  return (
    <View style={styles.box} accessibilityLabel={label}>
      <WebView
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://cdn.jsdelivr.net/' }}
        javaScriptEnabled
        setBuiltInZoomControls
        setDisplayZoomControls={false}
        style={styles.web}
        onMessage={e => {
          const word = e.nativeEvent.data;
          if (word === 'error') {
            setState('error');
          } else if (word === 'shown' || word === 'done') {
            setState('shown');
          }
        }}
        onError={() => setState('error')}
      />
      {state !== 'shown' && (
        <View style={styles.over}>
          {state === 'loading' ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <AppText color={colors.white} weight={600} style={styles.center}>
              The PDF could not be opened. Check the internet and try again, or ask the school for it.
            </AppText>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, width: '100%' },
  web: { flex: 1, backgroundColor: 'transparent' },
  over: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { textAlign: 'center', paddingHorizontal: 24 },
});
