"""Cache versions for public map assets. Keep older tags for unchanged files."""
VERSIONS={
 'scene.js':'history1','fullscreen.js':'history1',
 'city-picker.js':'2','detail.js':'explore1'
}
for name in ['explore-map.js','explore-overlay.js','explore-overlay.css','explore-model.js','explore-demo.js',
             'explore-services.js','explore-icons.css','explore-trail.js','explore-history-stops.js',
             'explore-ride-stops.js','explore-platform.js']:
 VERSIONS[name]='replay1'
for name in ['explore-geometry.js','explore-replay.js']:
 VERSIONS[name]='replay2'
for name in ['site-header.css','workspace.css','split-layout.js','atlas.js','explore.js','explore-history-view.js','explore-history.js','explore-icons.js',
             'explore-guides.js','explore-resume.js','explore.css']:
 VERSIONS[name]='mapedit1'
# Version changed assets and every module importing them.
for name in [
 'atlas.css','atlas.js','detail.js','explore-demo.js','explore-geometry.js','explore-guides.js',
 'explore-history-stops.js','explore-history-view.js','explore-history.js','explore-icons.css',
 'explore-icons.js','explore-map.js','explore-model.js','explore-overlay.css','explore-overlay.js',
 'explore-platform.js','explore-replay.js','explore-resume.js','explore-ride-stops.js',
 'explore-services.js','explore-share.js','explore-stop.js','explore-trail.js','explore.css','explore.js',
 'interaction.css','live.css','map-markers.css','map-scale.js','metro-transfers.js','model.js','my-location.js',
 'platforms.js','query.js','routes.js','sample.js','scene.js','site-header.css','split-layout.js','stop-layer.js',
 'viewport-stops.js','workspace.css',
]:
 VERSIONS[name]='mapedit2'
for name in [
 'atlas.js','detail.js','explore-guides.js','explore-history-view.js','explore-icons.js',
 'explore-map.js','explore-services.js','explore.js','interaction.css','map-markers.css',
 'metro-transfers.js','scene.js','stop-layer.js','workspace.css',
]:
 VERSIONS[name]='mapedit3'
for name in [
 'atlas.js','detail.js','explore-demo.js','explore-geometry.js','explore-guides.js',
 'explore-history-stops.js','explore-history-view.js','explore-history.js','explore-icons.js',
 'explore-map.js','explore-model.js','explore-replay.js','explore-resume.js','explore-services.js',
 'explore-stop.js','explore.js','metro-transfers.js','my-location.js','scene.js','stop-layer.js',
]:
 VERSIONS[name]='mapedit4'
RELEASE='mapedit5'
for name in [
 'atlas.js','city-picker.js','detail.js','explore-demo.js','explore-file.js','explore-geometry.js',
 'explore-guides.js','explore-history-stops.js','explore-history-view.js','explore-history.js',
 'explore-icons.css','explore-icons.js','explore-image.js','explore-map.js','explore-model.js',
 'explore-overlay.css','explore-overlay.js','explore-replay.js','explore-resume.js',
 'explore-ride-stops.js','explore-services.js','explore-share.js','explore-stop.js','explore-trail.js',
 'explore.css','explore.js','map-markers.css','metro-transfers.js','my-location.js','scene.js',
 'stop-layer.js','vendor/html2canvas-1.4.1.min.js',
]:
 VERSIONS[name]=RELEASE
def versioned(source):
 for name,tag in VERSIONS.items():
  for quote in ("'",'"'):
   source=source.replace('./'+name+quote,'./'+name+'?v='+tag+quote)
 return source
