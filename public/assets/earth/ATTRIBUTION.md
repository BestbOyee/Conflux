# Earth texture attribution

The Earth textures in this directory are local copies of the Earth maps used by the
three.js examples. The three.js project is MIT-licensed. The underlying imagery is
public-domain NASA Earth observation imagery (Blue Marble day composite, Black
Marble / DMSP night-lights composite, and cloud / relief products).

| Local file | Source path in `mrdoob/three.js` (`examples/textures/planets/`) | Use |
| --- | --- | --- |
| `earth-day-2048.jpg` | `earth_atmos_2048.jpg` | Day-side colour map |
| `earth-lights-2048.png` | `earth_lights_2048.png` | Night-side city lights |
| `earth-clouds-1024.png` | `earth_clouds_1024.png` | Cloud layer (alpha map) |
| `earth-normal-2048.jpg` | `earth_normal_2048.jpg` | Surface relief normal map |
| `earth-specular-2048.jpg` | `earth_specular_2048.jpg` | Ocean specular mask |

Source repository: <https://github.com/mrdoob/three.js/tree/dev/examples/textures/planets>

NASA media usage guidelines: <https://www.nasa.gov/nasa-brand-center/images-and-media/>

These files are visual assets only. They do not define geographic or simulation
data; positions and coverage come from the simulation models in
`lib/simulation/`.
