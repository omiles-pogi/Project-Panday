const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, hooks, runtime, nodes, text, defaults } = require('./helpers/account-harness.cjs');

const plan = {
  areaSqm: 120, floors: 2, bedrooms: 3, bathrooms: 2, garageCars: 1,
  designStyle: 'Modern', exteriorConcept: 'White walls and a pitched roof', budget: 2500000,
};

test('PandAI opens one interactive 3D preview directly from the plan', () => {
  const { default: Card } = load('src/components/HousePreviewCard.tsx', {
    'react/jsx-runtime': runtime,
    'react-native': { Text: 'Text', View: 'View' },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    '@/components/HouseModelPreview': defaults('HouseModelPreview'),
  });
  const tree = Card({ plan });
  assert.match(text(tree), /3D House Preview/);
  const previews = nodes(tree, 'HouseModelPreview');
  assert.equal(previews.length, 1);
  assert.equal(previews[0].props.plan, plan);
  assert.equal(nodes(tree, 'Image').length, 0);
  assert.equal(nodes(tree, 'Pressable').length, 0);
  assert.equal(Card({ plan: null, compact: true }), null);
  assert.equal(Card({ plan: { ...plan, areaSqm: 0 }, compact: true }), null);
  assert.equal(nodes(Card({ plan, compact: true }), 'HouseModelPreview')[0].props.compact, true);
});

test('The fallback exterior still projects the rear and roof and supports drag, zoom, and reset', async () => {
  const modelApi = load('src/utils/houseModel.ts', {});
  const model = modelApi.buildHouseModel(plan);
  const front = modelApi.projectHouseModel(model, modelApi.HOUSE_CAMERA);
  const rear = modelApi.projectHouseModel(model, { ...modelApi.HOUSE_CAMERA, azimuth: Math.PI + 0.62 });
  assert.ok(front.some(face => face.id === 'house-front'));
  assert.ok(rear.some(face => face.id === 'house-back'));
  assert.ok(rear.some(face => face.id.startsWith('roof-') && face.id.endsWith('-slope')));
  assert.ok(model.faces.some(face => face.id === 'garage-front'));
  assert.ok(!modelApi.buildHouseModel({ ...plan, garageCars: 0 }).faces.some(face => face.id === 'garage-front'));

  const hook = hooks();
  const { default: HouseModel } = load('src/components/HouseExteriorFallback.tsx', {
    react: hook.react, 'react/jsx-runtime': runtime,
    'react-native': { PanResponder: { create: handlers => ({ panHandlers: handlers }) }, Pressable: 'Pressable', Text: 'Text', View: 'View' },
    'react-native-svg': { ...defaults('Svg'), G: 'G', Polygon: 'Polygon' },
    '@expo/vector-icons': { Ionicons: 'Icon' }, '@/utils/houseModel': modelApi,
  });
  const render = () => hook.render(() => HouseModel({ plan }));
  const geometry = tree => nodes(tree, 'Polygon').map(polygon => polygon.props.points);
  let tree = await render();
  const initial = geometry(tree);
  const viewport = nodes(tree, 'View').find(node => node.props.onPanResponderMove);
  viewport.props.onPanResponderGrant();
  viewport.props.onPanResponderMove(null, { dx: 75, dy: 12 });
  tree = await render();
  assert.notDeepEqual(geometry(tree), initial);
  const afterDrag = geometry(tree);
  const press = (tree, label) => nodes(tree, 'Pressable').find(button => button.props.accessibilityLabel === label).props.onPress();
  press(tree, 'Zoom in');
  tree = await render();
  assert.notDeepEqual(geometry(tree), afterDrag);
  press(tree, 'Reset 3D view');
  assert.deepEqual(geometry(await render()), initial);
});

const layoutApi = load('src/utils/houseLayout.ts', {});
const meshApi = load('src/utils/houseMesh.ts', {});
const furnitureApi = load('src/utils/houseFurniture.ts', { './houseLayout': layoutApi, './houseMesh': meshApi });
const sceneApi = load('src/utils/houseScene.ts', {
  './houseLayout': layoutApi, './houseMesh': meshApi, './houseFurniture': furnitureApi,
});

test('Two different plans produce distinct validated room programs and parking footprints', () => {
  const first = layoutApi.buildHouseLayout(plan);
  const custom = { ...plan, areaSqm: 200, bedrooms: 4, bathrooms: 3, garageCars: 2, layoutBrief: {
    lotWidthM: 16, lotDepthM: 16, extraSpaces: ['study', 'laundry', 'porch'], floorFinish: 'tile', openPlan: true,
  } };
  const second = layoutApi.buildHouseLayout(custom);
  for (const [layout, spec] of [[first, plan], [second, custom]]) {
    assert.ok(layoutApi.validateHouseLayout(layout));
    assert.equal(layout.floors.length, spec.floors);
    assert.ok(Math.abs(layout.width * layout.depth * layout.floors.length - spec.areaSqm) < 0.001);
    const rooms = layout.floors.flatMap(floor => floor.rooms);
    assert.equal(rooms.filter(room => room.kind === 'bedroom').length, spec.bedrooms);
    assert.equal(rooms.filter(room => room.kind === 'bathroom').length, spec.bathrooms);
    assert.equal(layout.parking, spec.garageCars);
    assert.ok(layoutApi.contains(layout.lot, layout.garage));
  }
  const extra = second.floors.flatMap(floor => floor.rooms);
  assert.ok(extra.some(room => room.kind === 'study'));
  assert.ok(extra.some(room => room.kind === 'laundry'));
  assert.ok(extra.some(room => room.kind === 'dining' && room.openToPrevious));
  assert.ok(layoutApi.contains(second.lot, second.porch));
  assert.equal(second.finish, 'tile');
  assert.equal(second.lot.w, 16);
  assert.equal(second.lot.d, 16);
  assert.notEqual(first.width, second.width);
  assert.equal(layoutApi.buildHouseLayout({ ...custom, layoutBrief: { ...custom.layoutBrief, lotDepthM: 4 } }), null);
  const disconnected = { ...first, floors: first.floors.map(floor => ({ ...floor, hall: { ...floor.hall, x: 0 } })) };
  assert.equal(layoutApi.validateHouseLayout(disconnected), false);
});

test('Saved-plan rooms have detailed meshes whose reservations clear walls, doors and other furniture', () => {
  const layout = layoutApi.buildHouseLayout(plan);
  const names = new Set();
  for (const [index, floor] of layout.floors.entries()) {
    for (const room of floor.rooms) {
      const { placed, missing } = furnitureApi.furnishRoom(room, layout);
      assert.equal(missing.length, 0);
      for (const [i, asset] of placed.entries()) {
        names.add(asset.name);
        assert.ok(layoutApi.contains(room, asset.rect));
        assert.ok(!layoutApi.overlaps(room.clearance, asset.rect));
        assert.ok(!placed.slice(i + 1).some(other => layoutApi.overlaps(asset.rect, other.rect)));
      }
    }
    const scene = sceneApi.buildHouseScene(layout, index);
    const solids = scene.layers.find(layer => layer.name === 'furniture').vertices;
    assert.ok(solids.length / meshApi.STRIDE > 10000);
    assert.ok(scene.layers.every(layer => layer.vertices.length % (3 * meshApi.STRIDE) === 0 && layer.vertices.every(Number.isFinite)));
    assert.equal(scene.omitted, 0);
  }
  for (const name of ['bed', 'wardrobe', 'sofa', 'coffee table', 'toilet', 'walk-in shower', 'dining table and four chairs']) {
    assert.ok(names.has(name), `Missing ${name}`);
  }
});

test('Furnished preview controls switch floors, visibility and camera views', async () => {
  const hook = hooks();
  const renderer = load('src/utils/houseRenderer.ts', { './houseMesh': meshApi });
  const { default: Preview } = load('src/components/HouseModelPreview.tsx', {
    react: hook.react, 'react/jsx-runtime': runtime,
    'react-native': {
      PanResponder: { create: handlers => ({ panHandlers: handlers }) }, Platform: { OS: 'web' },
      Modal: 'Modal', ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable', Text: 'Text', View: 'View',
    },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@expo/vector-icons': { Ionicons: 'Icon' }, '@/components/HouseExteriorFallback': defaults('Fallback'),
    '@/components/HouseGlSurface': defaults('GLSurface'), '@/utils/houseLayout': layoutApi,
    '@/utils/houseScene': sceneApi, '@/utils/houseRenderer': renderer,
  });
  const render = (compact = false) => hook.render(() => Preview({ plan, compact }));
  const viewport = tree => nodes(tree, 'HouseViewport')[0].props;
  const press = (tree, label) => nodes(tree, 'Action').find(node => node.props.label === label).props.onPress();
  let tree = await render();
  assert.equal(viewport(tree).floor, 0);
  assert.equal(viewport(tree).visibility.roof, false);
  press(tree, 'Floor 2');
  tree = await render();
  assert.equal(viewport(tree).floor, 1);
  press(tree, 'Show roof');
  press(tree, 'Show furniture');
  press(tree, 'Top-down view');
  tree = await render();
  assert.equal(viewport(tree).visibility.roof, true);
  assert.equal(viewport(tree).visibility.furniture, false);
  assert.equal(viewport(tree).camera.elevation, Math.PI / 2);
  press(tree, 'Zoom in');
  tree = await render();
  assert.ok(viewport(tree).camera.zoom > 1);
  press(tree, 'Reset 3D view');
  tree = await render();
  assert.equal(viewport(tree).camera, renderer.ISOMETRIC_CAMERA);
  press(tree, 'View in fullscreen');
  tree = await render();
  assert.equal(nodes(tree, 'Modal').length, 1);
  assert.equal(viewport(tree).floor, 1);
  press(tree, 'Exit fullscreen');
  tree = await render(true);
  assert.deepEqual(nodes(tree, 'Action').map(node => node.props.label), ['View in fullscreen']);
  press(tree, 'View in fullscreen');
  tree = await render(true);
  assert.equal(nodes(tree, 'Modal').length, 1);
  assert.ok(nodes(tree, 'Action').some(node => node.props.label === 'Floor 2'));
  assert.ok(nodes(tree, 'Action').some(node => node.props.label === 'Zoom in'));
});

test('The plan editor changes lot dimensions without losing earlier layout preferences', async () => {
  const hook = hooks();
  let result;
  const { default: Editor } = load('src/components/PlanEditorSheet.tsx', {
    react: hook.react, 'react/jsx-runtime': runtime, 'react-native': { Pressable: 'Pressable', Text: 'Text', View: 'View' },
    '@expo/vector-icons': { Ionicons: 'Icon' }, '@/components/Sheet': defaults('Sheet'),
    '@/components/ui': { Button: 'Button', ChipPicker: 'ChipPicker', Field: 'Field', InfoBox: 'InfoBox', SubmitButton: 'SubmitButton' },
    '@/context/ThemeContext': { useTheme: () => ({ chrome: {} }) }, '@/utils/budgetCategories': {}, '@/utils/currency': {},
  });
  const initial = { ...plan, projectTitle: 'Lot test', location: 'Quezon City', totalEstimate: 2300000,
    timelineValue: 6, timelineUnit: 'months', interiorConcept: '', phases: [], materials: [],
    budgetBreakdown: [{ category: 'Labor Costs', amount: 2300000 }],
    layoutBrief: { lotWidthM: 11, lotDepthM: 16, extraSpaces: ['porch'], floorFinish: 'wood', openPlan: false },
  };
  const render = () => hook.render(() => Editor({ plan: initial, visible: true, onSave: next => { result = next; }, onClose() {} }));
  const initialTree = await render();
  nodes(initialTree, 'Field').find(node => node.props.label === 'Lot width (m)').props.onChangeText('12.5');
  const edited = await render();
  nodes(edited, 'SubmitButton')[0].props.onPress();
  assert.equal(result.layoutBrief.lotWidthM, 12.5);
  assert.equal(result.layoutBrief.lotDepthM, 16);
  assert.equal(result.layoutBrief.extraSpaces, initial.layoutBrief.extraSpaces);
  assert.equal(result.layoutBrief.floorFinish, 'wood');
  assert.equal(result.totalEstimate, initial.totalEstimate);
});
