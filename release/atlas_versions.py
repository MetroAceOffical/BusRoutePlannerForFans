"""Cache versions for public map assets. Keep older tags for unchanged files."""
VERSIONS={
 'scene.js':'history1','fullscreen.js':'history1',
 'city-picker.js':'2','detail.js':'explore1'
}
RELEASE='mapedit1'
for name in ['explore-map.js','explore-overlay.js','explore-overlay.css','explore-model.js','explore-demo.js',
             'explore-services.js','explore-icons.css','explore-trail.js','explore-history-stops.js',
             'explore-ride-stops.js','explore-platform.js']:
 VERSIONS[name]='replay1'
for name in ['explore-geometry.js','explore-replay.js']:
 VERSIONS[name]='replay2'
for name in ['site-header.css','workspace.css','split-layout.js','atlas.js','explore.js','explore-history-view.js','explore-history.js','explore-icons.js',
             'explore-guides.js','explore-resume.js','explore.css']:
 VERSIONS[name]=RELEASE
def versioned(source):
 for name,tag in VERSIONS.items():
  for quote in ("'",'"'):
   source=source.replace('./'+name+quote,'./'+name+'?v='+tag+quote)
 return source
