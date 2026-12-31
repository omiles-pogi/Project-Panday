const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, hooks, nodes, text, deferred, tick, runtime, defaults } = require('./helpers/account-harness.cjs');
const colors = load('src/theme/colors.ts', {});
const contractorTypes = load('src/types/contractor.ts', {});
const teamDetails = load('src/components/ContractorTeamDetails.tsx', {
  'react/jsx-runtime': runtime, 'react-native': { Text: 'Text', View: 'View' },
});
const overview = (id = 7, extra = {}) => ({ projectId: id, title: `Project ${id}`, status: 'active', canInvite: true,
  approvedPlan: { budgetBreakdown: [{ category: 'Foundation and Excavation' }], phases: [{ name: 'Masonry' }] },
  team: [], pendingWorkers: [], pendingContractorIds: [], metrics: { total: 0, active: 0, pending: 0, needed: null }, ...extra });
const worker = (id, extra = {}) => ({ id, name: `Recorded worker ${id}`, trade: 'Mason', skills: ['Masonry'], averageRating: null, ratingCount: 0, minDailyWage: null, matchedSkillCount: 1, ...extra });
const contractor = (id, extra = {}) => ({ id, name: `Recorded contractor ${id}`, specialization: 'Residential', skills: ['Masonry'], averageRating: null, ratingCount: 0, matchedSkillCount: 1, ...extra });
async function harness(options = {}) {
  const h = hooks(); let context = { activeProjectKey: options.key ?? '7', ready: true, refreshProjectSelection: async () => { validations++; } };
  let current = options.overview ?? overview(); let recommendations = options.workers ?? [worker(21)];
  const routes = [], invitations = [], contractorInvitations = [], requests = [], searches = [], contractorSearches = []; let validations = 0;
  let theme = { mode: options.mode ?? 'light', chrome: options.mode === 'dark' ? colors.darkChrome : colors.lightChrome };
  const react = h.react;
  const ui = load('src/components/homeowner/WorkersTabUI.tsx', {
    'react/jsx-runtime': runtime,
    'react-native': { Image: 'Image', Text: 'Text', View: 'View', Pressable: 'Pressable', StyleSheet: { create: value => value } },
    '@expo/vector-icons': { Ionicons: 'Icon' }, 'expo-linear-gradient': { LinearGradient: 'Gradient' },
    '@/context/ThemeContext': { useTheme: () => theme }, '@/components/ProfilePhoto': { ProfileAvatar: 'Avatar' },
    '@/components/MessageButton': defaults('Message'), '@/utils/currency': { peso: value => `PHP ${value}` },
    '@/components/ContractorTeamDetails': teamDetails,
    '@/components/teamActionStyles': load('src/components/teamActionStyles.ts', {}),
    '../../../assets/home-hero-house.png': 'house.png', '../../../assets/workers-build-team.png': 'crew.png',
  });
  const expandUI = node => {
    if (Array.isArray(node)) return node.map(expandUI);
    if (!node || typeof node !== 'object') return node;
    const children = node.type === 'Directory'
      ? [node.props.beforeBanner, {type:ui.BuildTeamBanner,props:{canInvite:true,onBrowse:()=>routes.push('/homeowner/find-team')}}, 'Explore Contractors', node.props.children, 'Explore Skilled Workers']
      : Object.values(ui).includes(node.type) || node.type === teamDetails.default ? node.type(node.props) : node.props?.children;
    return { ...node, props: { ...node.props, children: expandUI(children) } };
  };
  const resource = load('src/hooks/useFocusedResource.ts', {
    react, 'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    'expo-router': { useFocusEffect: callback => react.useEffect(callback, [callback]) },
  }, { setInterval: () => 0, clearInterval: () => {} });
  const Screen = load('src/screens/homeowner/WorkersDashboard.tsx', {
    react, 'react/jsx-runtime': runtime,
    'react-native': { Text: 'Text', View: 'View', Pressable: 'Pressable', ActivityIndicator: 'Spinner', StyleSheet: { create: value => value }, useWindowDimensions: () => ({ width: options.width ?? 390, fontScale: options.fontScale ?? 1 }) },
    'expo-router': { router: { push: path => routes.push(path) } }, '@expo/vector-icons': { Ionicons: 'Icon' },
    '@/components/ui': { Screen: 'Screen' }, '@/components/ProfilePhoto': { ProfileAvatar: 'Avatar' },
    '@/components/MessageButton': defaults('Message'), '@/components/TeamActivity': defaults('Activity'),
    '@/components/homeowner/TeamProfileDetails': defaults('Details'),
    '@/components/homeowner/PendingTeamApplications': defaults('Pending'), '@/components/homeowner/WorkersTabUI': ui,
    '@/components/homeowner/WorkersDirectory': defaults('Directory'),
    '@/utils/workersLayout': load('src/utils/workersLayout.ts', {}),
    '@/context/PlanContext': { usePlan: () => context }, '@/context/ThemeContext': { useTheme: () => theme },
    '@/hooks/useFocusedResource': resource,
    '@/services/api/homeownerTeam': { fetchHomeownerTeam: async id => { requests.push(id); const base = options.fetch ? await options.fetch(id) : current;
      return { ...base, recommendations: options.searchError || options.contractorSearchError ? null : {
        projectId: base.projectId, planApproved: !!base.approvedPlan, workers: recommendations.filter(p=>p.matchedSkillCount>0),
        contractors: options.contractorRecommendations ?? (options.contractors ?? []).filter(p=>p.matchedSkillCount>0),
      }}; } },
    '@/services/api/workers': { searchWorkers: async params => { searches.push(params); if (options.searchError) throw new Error('Search offline'); return recommendations; } },
    '@/services/api/contractors': { searchContractors: async params => { contractorSearches.push(params); if (options.contractorSearchError) throw new Error('Contractors offline'); return options.contractors ?? []; } },
    '@/services/api/projects': {
      assignWorkerToProject: async (...args) => { invitations.push(args); return options.invite ? options.invite(...args) : { status: 'pending' }; },
      assignContractorToProject: async (...args) => { contractorInvitations.push(args); return options.inviteContractor ? options.inviteContractor(...args) : { status: 'pending' }; },
    },
    '@/utils/currency': { peso: value => `PHP ${value}` },
  }).default;
  const render = async () => expandUI(await h.render(Screen));
  return { tree: await render(), render, h, routes, invitations, contractorInvitations, requests, searches, contractorSearches, setOverview: value => { current = value; }, setContext: value => { context = { ...context, ...value }; }, setWorkers: value => { recommendations = value; }, setTheme: value => { theme = value; } };
}
const actions = (tree, label) => [...nodes(tree, 'Action').filter(node => node.props.label === label), ...nodes(tree, 'Pressable').filter(node => text(node).trim() === label)];
const metric = (tree, label) => nodes(nodes(tree, 'View').find(node => node.props.accessibilityLabel?.startsWith(`${label}:`)), 'Text')[0]?.props.children;

test('current worker and contractor team cards and recommendations pass saved portrait URLs in both themes', async () => {
  const workerUrl = '/api/account/photo/11/worker.jpg';
  const contractorUrl = '/api/account/photo/12/contractor.png';
  const recommendedUrl = '/api/account/photo/21/recommended.jpg';
  for (const mode of ['light', 'dark']) {
    const app = await harness({ mode, overview: overview(7, { team: [
      { ...worker(11), role: 'worker', status: 'Assigned', photoUrl: workerUrl },
      { id: 12, name: 'Recorded contractor', role: 'contractor', status: 'Assigned', specialization: 'Residential', skills: [], averageRating: null, ratingCount: 0, photoUrl: contractorUrl },
    ] }), contractorRecommendations: [contractor(21, { photoUrl: recommendedUrl })] });
    const urls = nodes(app.tree, 'Avatar').map(node => node.props.url);
    for (const url of [workerUrl, contractorUrl, recommendedUrl]) assert.ok(urls.includes(url));
    assert.equal(app.invitations.length, 0);
    app.h.unmount();
  }
});

test('public profiles show contractor availability and completed work, or worker skills', async () => {
  for (const role of ['worker', 'contractor']) {
    const h = hooks();
    const data = { id: 42, name: 'Recorded applicant', photoUrl: '/api/account/photo/42/saved.jpg', yearsExperience: 4,
      ratings: [], averageRating: null, ratingCount: 0, skills: ['Concrete'],
      ...(role === 'worker' ? { trade: 'Mason' } : {
        companyName: 'Recorded Company', availabilityStatus: 'unavailable', hasLicenseOnFile: true, completedProjectCount: 0,
      }) };
    const Details = load('src/components/homeowner/TeamProfileDetails.tsx', {
      react: h.react, 'react/jsx-runtime': runtime,
      'react-native': { ActivityIndicator: 'Spinner', Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'Scroll', Text: 'Text', View: 'View' },
      '@expo/vector-icons': { Ionicons: 'Icon' }, '@/context/ThemeContext': { useTheme: () => ({ chrome: colors.lightChrome }) },
      '@/hooks/useFocusedResource': { useFocusedResource: () => ({ data, loading: false }) },
      '@/services/api/workers': {}, '@/services/api/contractors': {}, '@/utils/currency': {},
      '@/components/ProfilePhoto': { ProfileAvatar: 'Avatar' },
      '@/components/ContractorTeamDetails': teamDetails,
      '@/types/contractor': contractorTypes,
    }).default;
    const tree = await h.render(() => Details({ member: { id: 42, name: data.name, role }, onClose() {} }));
    assert.equal(nodes(tree, 'Avatar')[0].props.url, data.photoUrl);
    if (role === 'worker') {
      assert.match(text(tree), /Mason/);
      assert.match(text(tree), /Concrete/);
    } else {
      assert.match(text(tree), /Recorded Company/);
      assert.match(text(tree), /Availability:\s+Unavailable/);
      assert.match(text(tree), /License \/ ID:\s+On file/);
      assert.match(text(tree), /Completed projects in Panday:\s+0/);
      assert.doesNotMatch(text(tree), /Concrete/);
    }
  }
});

test('recommended contractor companies show their own team roles and can open the public profile', async () => {
  const first = contractor(41, { companyName: 'Omiles Contractor Team', matchedSkillCount: 0, teamRoles: ['Engineer', 'Architect'] });
  const second = contractor(42, { companyName: 'Contractor 2', matchedSkillCount: 0, teamRoles: ['Engineer'] });
  const app = await harness({ workers: [], contractorRecommendations: [first, second] });
  const expected = ['Omiles Contractor Team', 'Team Details', 'Engineer, Architect', 'Contractor 2', 'Team Details', 'Engineer'];
  const labels = nodes(app.tree, 'Text').map(node => text(node).trim()).filter(label => expected.includes(label));
  assert.deepEqual(labels, expected);
  nodes(app.tree, 'Pressable').find(node => node.props.accessibilityLabel === "View Omiles Contractor Team's profile").props.onPress();
  assert.equal(nodes(await app.render(), 'Details')[0].props.member.id, first.id);
  app.h.unmount();
});

test('workers dashboard orders real project sections, omits fake data and preserves the existing browse destination', async () => {
  const app = await harness(); const body = text(app.tree);
  assert.ok(body.indexOf('Team Overview') < body.indexOf('Build Your Team'));
  assert.ok(body.indexOf('Build Your Team') < body.indexOf('Current Team'));
  assert.ok(body.indexOf('Explore Contractors') < body.indexOf('Current Team'));
  assert.equal(nodes(app.tree,'Directory').length,1);
  assert.equal(nodes(app.tree,'Pending')[0].props.projectId,7);
  assert.ok(body.indexOf('Current Team') < body.indexOf('Recommended Contractors'));
  assert.ok(body.indexOf('Recommended Contractors') < body.indexOf('Explore Skilled Workers'));
  assert.match(body, /No team members yet/); assert.match(body, /Needed/); assert.doesNotMatch(body, /staffing headcount target/);
  nodes(app.tree, 'Pressable').find(node => node.props.accessibilityLabel === 'Team statistics information').props.onPress();
  assert.match(text(await app.render()), /staffing headcount target/);
  assert.doesNotMatch(body, /match score|100%|Available now|PHP 0/);
  assert.equal(app.requests[0], 7); assert.equal(app.searches.length, 0);
  actions(app.tree, 'Find Contractors')[0].props.onPress(); assert.deepEqual(app.routes, ['/homeowner/find-team']);
  assert.equal(metric(app.tree, 'Needed'), '—'); assert.equal(metric(app.tree, 'Total Team'), 0);
});

test('current team preview expands and View, worker messaging and real assignment activity keep the correct IDs', async () => {
  const team = [11, 12, 13, 14].map(id => ({ ...worker(id), role: 'worker', status: 'Assigned' }));
  const app = await harness({ overview: overview(7, { team, metrics: { total: 4, active: 4, pending: 0, needed: null } }) });
  assert.equal(nodes(app.tree, 'Message').length, 3);
  actions(app.tree, 'View All')[0].props.onPress(); let tree = await app.render(); assert.equal(nodes(tree, 'Message').length, 4);
  const message = nodes(tree, 'Message')[0].props;
  assert.equal(message.projectId, 7); assert.equal(message.workerId, 11); assert.equal(message.contractorId, undefined);
  assert.equal(message.chatPath(123), '/homeowner/messages/123');
  actions(tree, 'View')[0].props.onPress(); tree = await app.render(); assert.equal(nodes(tree, 'Details')[0].props.member.id, 11);
  const tasks = actions(tree, 'Tasks')[0]; assert.equal(tasks.props.accessibilityLabel, 'Assignment');
  tasks.props.onPress(); tree = await app.render(); assert.equal(nodes(tree, 'Activity')[0].props.projectId, 7);
  assert.match(text(tree), /Individual schedules are not recorded/);
});

test('assigned workers stay visible without homeowner worker recruitment actions', async () => {
  const app = await harness({ overview: overview(7, { team: [{ ...worker(21), role: 'worker', status: 'Assigned' }], pendingWorkers: [{ workerId: 23, initiatedBy: 'worker' }] }),
    workers: [worker(21), worker(23), worker(24)] });
  assert.deepEqual(nodes(app.tree, 'Identity').map(node => node.props.person.id), [21]);
  assert.equal(nodes(app.tree, 'RecommendedWorkerCard').length, 0);
  assert.equal(nodes(app.tree, 'Pending')[0].props.projectId, 7);
});

test('contractor recommendations preserve endpoint ranking and exclude already assigned contractors',async()=>{
  for(const mode of ['light','dark']){
    const app=await harness({mode,overview:overview(7,{team:[{...contractor(41),role:'contractor',status:'Assigned'}]}),
      workers:[worker(23,{score:90}),worker(22,{score:70}),worker(24,{matchedSkillCount:0})],
      contractorRecommendations:[contractor(43,{photoUrl:'/api/account/photo/43/saved.jpg',averageRating:4.8,ratingCount:5}),contractor(42),contractor(41),contractor(44,{matchedSkillCount:0})]});
    const cards=nodes(app.tree,'RecommendedWorkerCard');
    assert.deepEqual(cards.map(card=>card.props.worker.id),[43,42,44]);
    assert.equal(app.searches.length,0); assert.equal(app.contractorSearches.length,0);
    assert.ok(nodes(app.tree,'Avatar').some(node=>node.props.url==='/api/account/photo/43/saved.jpg'));
    assert.doesNotMatch(text(app.tree),/AI match score|100%|PHP 0/);
    assert.equal(nodes(app.tree,'Directory').length,1);
    assert.ok(text(app.tree).indexOf('Explore Contractors')<text(app.tree).indexOf('Recommended Contractors'));
  }
});

test('recommended contractors keep profile viewing and guarded invitations on the selected project',async()=>{
  const gate=deferred();const app=await harness({contractors:[contractor(43)],inviteContractor:()=>gate.promise});
  const card=nodes(app.tree,'RecommendedWorkerCard').find(node=>node.props.worker.id===43);
  card.props.onView();let tree=await app.render();assert.equal(nodes(tree,'Details')[0].props.member.role,'contractor');
  assert.equal(nodes(tree,'Details')[0].props.member.id,43);
  card.props.onInvite();card.props.onInvite();await tick();assert.deepEqual(app.contractorInvitations,[[7,43]]);
  app.setOverview(overview(7,{pendingContractorIds:[43]}));gate.resolve({status:'pending'});tree=await app.render();
  const saved=nodes(tree,'RecommendedWorkerCard').find(node=>node.props.worker.id===43);
  assert.equal(saved.props.disabled,true);assert.equal(saved.props.inviteLabel,'Invite Sent');
});

test('empty and failed recommendations leave the complete directory and the active project recommendation section visible',async()=>{
  const empty=await harness({workers:[worker(23,{matchedSkillCount:0})],contractors:[contractor(43,{matchedSkillCount:0})]});
  assert.match(text(empty.tree),/Recommended Contractors/);assert.match(text(empty.tree),/No recommendations available yet/);
  assert.equal(nodes(empty.tree,'Directory').length,1);
  const partial=await harness({searchError:true,contractors:[contractor(43)]});
  assert.equal(nodes(partial.tree,'RecommendedWorkerCard').length,0);
  assert.match(text(partial.tree),/current team is still available/);assert.equal(nodes(partial.tree,'Directory').length,1);
  const other=await harness({contractorSearchError:true});
  assert.equal(nodes(other.tree,'RecommendedWorkerCard').length,0);
});

test('without a current construction project recommendations are hidden and no plan matching requests run',async()=>{
  for(const options of [{key:'draft:new'},{overview:overview(7,{status:'not_started',canInvite:false})},{overview:overview(7,{status:'completed'})}]){
    const app=await harness(options);
    assert.equal(nodes(app.tree,'Directory').length,1);assert.doesNotMatch(text(app.tree),/Recommended Contractors/);
    assert.equal(app.searches.length,0);assert.equal(app.contractorSearches.length,0);
  }
  const noPlan=await harness({overview:overview(7,{approvedPlan:null})});
  assert.match(text(noPlan.tree),/No recommendations available yet/);assert.equal(noPlan.searches.length,0);assert.equal(noPlan.contractorSearches.length,0);
});

test('duplicate invite taps send one existing API request and refresh the true pending count after success', async () => {
  const gate = deferred();
  const app = await harness({ contractors:[contractor(21)], inviteContractor: () => gate.promise });
  const send = actions(app.tree, 'Invite')[0].props.onPress;
  send(); send(); await tick(); assert.deepEqual(app.contractorInvitations, [[7, 21]]);
  app.setOverview(overview(7, { pendingContractorIds: [21], metrics: { total: 0, active: 0, pending: 1, needed: null } }));
  gate.resolve({ status: 'pending' }); await tick(); const tree = await app.render();
  assert.equal(actions(tree, 'Invite Sent')[0].props.disabled, true); assert.ok(app.requests.length >= 2);
  assert.equal(metric(tree, 'Pending'), 1);
  assert.doesNotMatch(text(tree), /Sending/);
});

test('failed invitation unlocks retry without inventing a pending request; stale invitation completion after unmount cannot refresh another project', async () => {
  const app = await harness({ contractors:[contractor(21)], inviteContractor: async () => { throw new Error('Invite failed'); } });
  actions(app.tree, 'Invite')[0].props.onPress(); await tick(); let tree = await app.render();
  assert.match(text(tree), /Invite failed/); assert.equal(actions(tree, 'Invite')[0].props.disabled, false);
  const gate = deferred(); const old = await harness({ contractors:[contractor(21)], inviteContractor: () => gate.promise });
  actions(old.tree, 'Invite')[0].props.onPress(); old.h.unmount(); gate.resolve({ status: 'pending' }); await tick();
  assert.equal(old.requests.length, 1);
});

test('no selected project or an unfinished draft shows the public directory without global/default team reads', async () => {
  const empty = await harness({ key: 'draft:unique' }); assert.equal(empty.requests.length, 0);
  assert.equal(nodes(empty.tree, 'Directory').length, 1);
  const draft = await harness({ overview: overview(7, { canInvite: false, status: 'not_started', approvedPlan: null }) });
  assert.equal(draft.searches.length, 0); assert.equal(nodes(draft.tree, 'Directory').length, 1);
});

test('one directory remains visible while the selected project loads and when team loading fails',async()=>{
  const pending=deferred();const app=await harness({fetch:()=>pending.promise});
  assert.equal(nodes(app.tree,'Directory').length,1);assert.equal(nodes(app.tree,'Spinner').length,1);
  assert.equal(nodes(app.tree,'Directory')[0].props.renderInvite(worker(11),'worker').props.disabled,true);
  pending.resolve(overview());const tree=await app.render();
  assert.equal(nodes(tree,'Directory').length,1);assert.equal(nodes(tree,'Pending').length,1);assert.equal(nodes(tree,'Spinner').length,0);
  const failed=await harness({fetch:async()=>{throw Error('Team offline');}});
  assert.equal(nodes(failed.tree,'Directory').length,1);assert.match(nodes(failed.tree,'Directory')[0].props.teamError,/offline/);
});

test('directory contractor invitations use the selected project and reflect persisted pending and assigned records',async()=>{
  const gate=deferred();
  const app=await harness({inviteContractor:()=>gate.promise});
  const action=nodes(app.tree,'Directory')[0].props.renderInvite({id:32});
  assert.equal(action.props.disabled,false);
  action.props.onPress();action.props.onPress();await tick();
  assert.deepEqual(app.contractorInvitations,[[7,32]]);
  assert.deepEqual(app.invitations,[]);
  app.setOverview(overview(7,{pendingContractorIds:[32],metrics:{total:0,active:0,pending:1,needed:null}}));
  gate.resolve({status:'pending'});let tree=await app.render();
  assert.equal(nodes(tree,'Directory')[0].props.renderInvite({id:32}).props.label,'Request Pending');
  app.setOverview(overview(7,{team:[{...contractor(32),role:'contractor',status:'Assigned'}]}));
  await nodes(tree,'Pending')[0].props.onChanged();tree=await app.render();
  assert.equal(nodes(tree,'Directory')[0].props.renderInvite({id:32}).props.label,'On Project');
  assert.equal(nodes(tree,'Directory').length,1);
});

test('directory invitations stay disabled without a verified eligible project',async()=>{
  for(const options of [{key:'draft:one'},{overview:overview(7,{status:'not_started',canInvite:false})}]){
    const app=await harness(options);const render=nodes(app.tree,'Directory')[0].props.renderInvite;
    for(const role of ['worker','contractor']) { const action=render({id:31},role);assert.equal(action.props.disabled,true);action.props.onPress(); }
    assert.equal(app.invitations.length,0);assert.equal(app.contractorInvitations.length,0);
  }
});

test('late project A reads cannot overwrite project B; recommendation failures preserve the real team', async () => {
  const a = deferred(); const b = deferred();
  const app = await harness({ fetch: id => id === 7 ? a.promise : b.promise });
  app.setContext({ activeProjectKey: '8' }); await app.render();
  b.resolve(overview(8)); await tick(); let tree = await app.render(); assert.match(text(tree), /Project 8/);
  a.resolve(overview(7)); await tick(); tree = await app.render(); assert.match(text(tree), /Project 8/); assert.doesNotMatch(text(tree), /Project 7/);
  const offline = await harness({ searchError: true, overview: overview(7, { team: [{ ...worker(41), role: 'worker', status: 'Assigned' }] }) });
  assert.equal(nodes(offline.tree, 'Message').length, 1); assert.match(text(offline.tree), /current team is still available/);
});

test('light and dark dashboard surfaces follow theme tokens and worker profile details use only the existing profile API', async () => {
  for (const mode of ['light', 'dark']) {
    const app = await harness({ mode });
    const surfaces = nodes(app.tree, 'View').filter(node => Array.isArray(node.props.style) && node.props.style.some(style => style?.borderRadius === 18));
    assert.ok(surfaces.some(node => node.props.style.some(style => style?.backgroundColor === (mode === 'light' ? '#ffffff' : '#1a1d27'))));
  }
  const h = hooks(); const calls = [];
  const Details = load('src/components/homeowner/TeamProfileDetails.tsx', {
    react: h.react, 'react/jsx-runtime': runtime, 'react-native': { ActivityIndicator: 'Spinner', Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'Scroll', Text: 'Text', View: 'View' },
    '@expo/vector-icons': { Ionicons: 'Icon' }, '@/context/ThemeContext': { useTheme: () => ({ chrome: colors.lightChrome }) },
    '@/hooks/useFocusedResource': { useFocusedResource: loader => { calls.push(loader); return { data: null, loading: true }; } },
    '@/services/api/workers': { fetchWorkerProfile: async id => { calls.push(id); return worker(id); } },
    '@/services/api/contractors': {}, '@/components/ProfilePhoto': { ProfileAvatar: 'Avatar' }, '@/utils/currency': {},
    '@/components/ContractorTeamDetails': teamDetails,
    '@/types/contractor': contractorTypes,
  }).default;
  await h.render(() => Details({ member: { id: 42, name: 'Recorded name', role: 'worker' }, onClose() {} }));
  await calls[0](); assert.equal(calls.at(-1), 42);
});

test('team client rejects invalid, mismatched or completed project snapshots without choosing a fallback', async () => {
  const requests = []; let response = overview(7);
  const api = load('src/services/api/homeownerTeam.ts', { '@/services/api/client': { apiFetch: async path => { requests.push(path); return response; } } });
  await assert.rejects(api.fetchHomeownerTeam(0)); assert.equal(requests.length, 0);
  assert.equal((await api.fetchHomeownerTeam(7)).projectId, 7); assert.equal(requests[0], '/api/projects/7/team-overview');
  response = overview(8); await assert.rejects(api.fetchHomeownerTeam(7), /no longer available/);
  response = overview(7, { status: 'completed' }); await assert.rejects(api.fetchHomeownerTeam(7), /no longer available/);
});

test('worker message navigation ignores a conversation response after its project is retired', async () => {
  const h = hooks(); const gate = deferred(); let current = true; const requests = [], routes = [];
  const Message = load('src/components/MessageButton.tsx', {
    react: h.react, 'react/jsx-runtime': runtime, '@expo/vector-icons': { Ionicons: 'Icon' },
    'react-native': { ActivityIndicator: 'Spinner', Pressable: 'Pressable', Text: 'Text', View: 'View' },
    'expo-router': { router: { push: route => routes.push(route) } },
    '@/components/teamActionStyles': load('src/components/teamActionStyles.ts', {}),
    '@/services/api/chat': { startConversation: async (...args) => { requests.push(args); return gate.promise; } },
  }).default;
  const tree = await h.render(() => Message({ projectId: 7, workerId: 42, label: 'Message worker', chatPath: id => `/homeowner/messages/${id}`, isCurrent: () => current }));
  nodes(tree, 'Pressable')[0].props.onPress(); assert.deepEqual(requests, [[7, undefined, 42]]);
  current = false; gate.resolve({ id: 99 }); await tick(); assert.equal(routes.length, 0);
});
