const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, hooks, nodes, text, runtime, defaults, deferred, tick, theme } = require('./helpers/account-harness.cjs');
const worker = (id, extra = {}) => ({ id, name: `Worker ${id}`, trade: 'Mason', skills: ['Masonry'], averageRating: null, ratingCount: 0, matchedSkillCount: 0, ...extra });
const contractor = (id, extra = {}) => ({ id, name: `Contractor ${id}`, specialization: 'Residential', companyName: 'Construction Company', skills: ['Renovation'], averageRating: 4.5, ratingCount: 2, matchedSkillCount: 0, ...extra });

async function directory(options = {}) {
  const h = hooks(), calls = [], routes = []; let attempts = 0;
  const resource = load('src/hooks/useFocusedResource.ts', {
    react: h.react, 'expo-router': { useFocusEffect: fn => h.react.useEffect(fn, [fn]) },
    'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
  }, { setInterval: () => 0, clearInterval() {} });
  const directoryExports = load('src/components/homeowner/WorkersDirectory.tsx', {
    react: h.react, 'react/jsx-runtime': runtime,
    'react-native': { ActivityIndicator: 'Spinner', Text: 'Text', TextInput: 'Search', Pressable: 'Button', View: 'View', Keyboard: { dismiss() {} } },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    'expo-router': { router: { push: path => routes.push(path) } },
    '@/components/ui': { Field: 'Field', Screen: 'Screen' }, '@/components/ProfilePhoto': { ProfileAvatar: 'Avatar' },
    '@/context/ThemeContext': { useTheme: () => options.theme ?? theme }, '@/hooks/useFocusedResource': resource,
    '@/services/api/workers': { searchWorkers: async params => { calls.push(['workers', params]); return options.workers ? options.workers(params) : [worker(11), worker(12, { trade: 'Electrician', skills: ['Wiring'] })]; } },
    '@/services/api/contractors': { searchContractors: async params => { calls.push(['contractors', params]); return options.contractors ? options.contractors(params) : [contractor(21)]; } },
    './WorkersTabUI': Object.fromEntries(['Action','BuildTeamBanner','Identity','Skills','WorkersSectionTitle'].map(name => [name, name])),
    './TeamProfileDetails': defaults('Profile'),
    '@/components/ContractorTeamDetails': defaults('TeamDetails'),
    './WorkersFilterDrawer': defaults('FilterDrawer'),
    '@/utils/workersFilters': load('src/utils/workersFilters.ts', {}),
    './ProjectHiringPrompt': { ...defaults('ProjectPrompt'), useHiringProjectPrompt: () => ({ disabled: options.unverified, requireProject: () => attempts++ }) },
  });
  const render = () => h.render(() => {
    if (options.workersOnly) return directoryExports.WorkerDirectory(options.props ?? {});
    const directory = directoryExports.default(options.props ?? {});
    return directory.type(directory.props);
  });
  return { render, tree: await render(), calls, routes, attempts: () => attempts, h };
}
const action = (tree, label) => nodes(tree, 'Action').find(n => n.props.accessibilityLabel === label || n.props.label === label);
const change = (tree, label, value) => nodes(tree, 'Search').find(n => n.props.accessibilityLabel === label).props.onChangeText(value);
const openFilters = async app => { nodes(await app.render(), 'Button').find(n => n.props.accessibilityLabel === 'Filter workers').props.onPress(); return nodes(await app.render(),'FilterDrawer')[0]; };

test('contractor directory loads workers only and filters by additional and custom specialties', async () => {
  const app = await directory({ workersOnly: true, workers: async () => [
    worker(11, { skills: ['Waterproofing Installer', 'Tile Setter'] }),
    worker(12, { trade: 'Electrician', skills: ['Wiring'] }),
  ] });
  assert.deepEqual(app.calls.map(call => call[0]), ['workers']);
  assert.equal(nodes(app.tree, 'BuildTeamBanner').length, 0);
  assert.equal(action(app.tree, 'Invite to Project'), undefined);
  assert.ok(nodes(app.tree, 'Search').some(node => node.props.accessibilityLabel === 'Search workers'));
  const drawer = await openFilters(app);
  drawer.props.onApply({ specialty: 'Waterproofing Installer', skills: [], minRate: '', maxRate: '' });
  drawer.props.onClose();
  const tree = await app.render();
  assert.deepEqual(nodes(tree, 'Identity').map(node => node.props.person.id), [11]);
  action(tree, "View Worker 11's profile").props.onPress();
  assert.equal(nodes(await app.render(), 'Profile')[0].props.member.id, 11);
  assert.ok(app.calls.every(call => call[0] === 'workers'));
  app.h.unmount();
});

test('contractor worker invites use only the chosen ongoing assignment and show saved pending requests', async () => {
  const h = hooks(), invitations = [];
  const project = { id: 7, title: 'Ongoing Project', status: 'active', workers: [worker(13)], pendingWorkerIds: [14] };
  const other = { id: 8, title: 'Another Project', status: 'active', workers: [] };
  const finished = { id: 9, title: 'Finished Project', status: 'completed', workers: [] };
  const gate = deferred();
  let refreshes = 0;
  const Route = load('src/app/(app)/contractor/workers.tsx', {
    react: h.react, 'react/jsx-runtime': runtime, 'react-native': { Text: 'Text', View: 'View' },
    '@/components/homeowner/WorkersDirectory': { WorkerDirectory: 'WorkerDirectory' },
    '@/components/homeowner/WorkersTabUI': { Action: 'Action', WorkersSectionTitle: 'Title' },
    '@/hooks/useFocusedResource': { useFocusedResource: () => ({
      data: [project, other, finished], loading: false, error: null,
      refresh: async () => { refreshes++; project.pendingWorkerIds.push(11); },
    }) },
    '@/services/api/projects': {
      fetchMyProjects: async () => [],
      assignWorkerToProject: async (...args) => { invitations.push(args); return gate.promise; },
    },
  }).default;
  let tree = await h.render(Route);
  assert.equal(tree.props.renderInvite(worker(11)), null);
  assert.equal(action(tree.props.header, 'Finished Project'), undefined);
  action(tree.props.header, 'Ongoing Project').props.onPress();
  tree = await h.render(Route);
  assert.equal(action(tree.props.renderInvite(worker(13)), 'On Project').props.disabled, true);
  assert.equal(action(tree.props.renderInvite(worker(14)), 'Request Pending').props.disabled, true);
  const send = action(tree.props.renderInvite(worker(11)), 'Invite to Project').props.onPress;
  send(); send();
  assert.deepEqual(invitations, [[7, 11]]);
  gate.resolve({ status: 'pending' });
  await tick();
  tree = await h.render(Route);
  assert.equal(refreshes, 1);
  assert.equal(action(tree.props.renderInvite(worker(11)), 'Request Pending').props.disabled, true);
  action(tree.props.header, 'Another Project').props.onPress();
  tree = await h.render(Route);
  assert.equal(action(tree.props.renderInvite(worker(11)), 'Invite to Project').props.disabled, false);
  h.unmount();
});

test('homeowners browse contractor teams first and can open worker profiles without a project', async () => {
  const workerUrl = '/api/account/photo/11/worker.jpg';
  const contractorUrl = '/api/account/photo/21/contractor.png';
  const home = await directory({
    unverified: true,
    contractors: async () => [contractor(21, { photoUrl: contractorUrl, teamRoles: ['Engineer'] })],
    workers: async () => [worker(11, { photoUrl: workerUrl })],
  });
  assert.deepEqual(home.calls.map(call => call[0]), ['workers', 'contractors']);
  assert.deepEqual(nodes(home.tree, 'Avatar').map(node => node.props.url), [contractorUrl, workerUrl]);
  assert.deepEqual(nodes(home.tree, 'Identity').map(node => node.props.person.name), ['Construction Company', 'Worker 11']);
  assert.deepEqual(nodes(home.tree, 'TeamDetails')[0].props.roles, ['Engineer']);
  assert.deepEqual(nodes(home.tree, 'WorkersSectionTitle').map(node => text(node)), ['Explore Contractors', 'Explore Skilled Workers']);
  assert.equal(nodes(home.tree, 'Action').filter(node => node.props.label === 'Invite to Project').length, 1);
  action(home.tree, "View Worker 11's profile").props.onPress();
  assert.deepEqual({ ...nodes(await home.render(), 'Profile')[0].props.member }, { id: 11, name: 'Worker 11', role: 'worker' });
  assert.equal(nodes(home.tree, 'ProjectPrompt').length, 1);
  nodes(home.tree, 'BuildTeamBanner')[0].props.onBrowse();
  assert.deepEqual(home.routes, ['/homeowner/find-team']);
  const trade = await directory({ workersOnly: true, workers: async () => [worker(11, { photoUrl: workerUrl })] });
  assert.deepEqual(nodes(trade.tree, 'Avatar').map(node => node.props.url), [workerUrl]);
  assert.deepEqual(trade.calls.map(call => call[0]), ['workers']);
});

test('a homeowner can open a contractor team profile without a project', async () => {
  const app = await directory();
  const count = app.calls.length;
  assert.equal(action(app.tree,'Invite to Project').props.disabled,true);
  action(app.tree, "View Construction Company's profile").props.onPress();
  const tree = await app.render();
  assert.deepEqual({ ...nodes(tree, 'Profile')[0].props.member }, { id: 21, name: 'Contractor 21', role: 'contractor' });
  action(tree,'Invite to Project').props.onPress();
  assert.equal(app.attempts(), 1); assert.equal(app.calls.length, count);
});

test('homeowner contractor search leaves the worker list available', async () => {
  const app = await directory({ contractors: async () => [contractor(21), contractor(22, {companyName:'Omiles Contractor Team'})] });
  assert.equal(nodes(app.tree,'Button').some(button => button.props.accessibilityLabel === 'Filter workers'),false);
  change(app.tree,'Search contractors','omiles');
  let tree=await app.render();
  assert.deepEqual(nodes(tree,'Identity').map(n=>n.props.person.id),[22,11,12]);
  change(tree,'Search contractors','Residential');
  tree=await app.render();
  assert.deepEqual(nodes(tree,'Identity').map(n=>n.props.person.id),[11,12]);
  assert.deepEqual(app.calls.map(call => call[0]), ['workers', 'contractors']);
});

test('directory errors can be retried and never look like an empty list', async () => {
  for (const workersOnly of [false,true]) {
    let fail=true;
    const fetch=async()=>{if(fail)throw Error('Connection unavailable');return [];};
    const app=await directory({ workersOnly, contractors:fetch, workers:fetch });
    const entity=workersOnly?'workers':'contractors';
    assert.match(text(app.tree).replace(/\s+/g,' '),new RegExp('Could not load approved '+entity));
    assert.doesNotMatch(text(app.tree),new RegExp('No approved '+entity));
    fail=false; action(app.tree,'Retry '+entity).props.onPress(); const tree=await app.render();
    assert.match(text(tree).replace(/\s+/g,' '),new RegExp('No approved '+entity+' are available yet'));
  }
});

test('a stale directory result cannot replace the results of newer filters', async () => {
  const old=deferred();let count=0;const app=await directory({workersOnly:true,workers:()=>{if(++count===1)throw Error('Unavailable');if(count===2)return old.promise;return Promise.resolve([worker(13,{minDailyWage:700})]);}});
  action(app.tree,'Retry workers').props.onPress();await app.render();const drawer=await openFilters(app);
  drawer.props.onApply({specialty:'',skills:[],minRate:'600',maxRate:''});drawer.props.onClose();let tree=await app.render();
  old.resolve([worker(99,{minDailyWage:900})]);tree=await app.render();assert.deepEqual(nodes(tree,'Identity').map(n=>n.props.person.id),[13]);
  app.h.unmount();
});

function flow(options={}) {
  const h=hooks(),routes=[],resumed=[],alerts=[];let creates=0;
  const context={ready:true,planningSessionsReady:true,activeProjectKey:'draft:blank',planningSessions:[],resumePlanningSession:key=>{resumed.push(key);return true;},refreshProjectSelection:async()=>{},...options};
  const module=load('src/components/homeowner/ProjectHiringPrompt.tsx',{
    react:h.react,'react/jsx-runtime':runtime,'react-native':{Alert:{alert:(...args)=>alerts.push(args)},Text:'Text',View:'View'},
    'expo-router':{router:{push:path=>routes.push(path)}},'@/context/PlanContext':{usePlan:()=>context},'@/context/ThemeContext':{useTheme:()=>theme},
    '@/hooks/useNewProjectFlow':{useNewProjectFlow:()=>({creatingProject:false,requestNewProject:()=>creates++,createError:null})},
    './WorkersTabUI':{Action:'Action',WorkersSectionTitle:'Title'},
  });
  return{render:()=>h.render(module.useHiringProjectPrompt),routes,resumed,alerts,creates:()=>creates,required:module.PROJECT_REQUIRED};
}

test('project actions are explicit, preserve unfinished conversations, and cannot create while selection is unverified', async()=>{
  const empty=flow();let current=await empty.render();assert.equal(empty.creates(),0);assert.equal(current.label,'Start a Project');
  current.requireProject();assert.equal(empty.alerts[0][1],empty.required);assert.equal(empty.creates(),0);
  empty.alerts[0][2][1].onPress();assert.equal(empty.creates(),1);
  const draft=flow({planningSessions:[{key:'draft:saved',title:'Saved project'}]});current=await draft.render();assert.equal(current.label,'Continue Project');current.start();
  assert.deepEqual(draft.resumed,['draft:saved']);assert.deepEqual(draft.routes,['/homeowner/project-chat']);assert.equal(draft.creates(),0);
  const checking=flow({ready:false,planningSessionsReady:false});current=await checking.render();current.start();current.requireProject();
  assert.equal(checking.creates(),0);assert.equal(checking.alerts[0][2].length,1);assert.equal(current.disabled,true);
  const selected=flow({activeProjectKey:'7',planningSessions:[{key:'draft:unrelated',title:'Other draft'}]});current=await selected.render();current.start();
  assert.deepEqual(selected.resumed,[]);assert.equal(selected.creates(),0);assert.deepEqual(selected.routes,['/homeowner/project-chat']);
});

test('Workers and Find Your Team routes expose browsing without a full-screen lifecycle gate while retaining per-project keys',()=>{
  let context={activeProjectKey:'draft:one',ready:false};
  for(const [file,name] of [['src/app/(app)/homeowner/(tabs)/marketplace.tsx','Dashboard'],['src/app/(app)/homeowner/find-team.tsx','Browse']]){
    const Route=load(file,{'react/jsx-runtime':runtime,'expo-router':{useLocalSearchParams:()=>({})},'@/context/PlanContext':{usePlan:()=>context},'@/screens/homeowner/WorkersDashboard':defaults('Dashboard'),'@/screens/homeowner/FindWorkers':defaults('Browse')}).default;
    const first=Route();assert.equal(first.type,name);context={activeProjectKey:'7',ready:true};assert.notEqual(Route().key,first.key);context={activeProjectKey:'draft:one',ready:false};
  }
});

async function browser(options={}) {
  const h=hooks(),calls=[],routes=[];let prompts=0;
  let current=h;
  const react=Object.fromEntries(Object.keys(h.react).map(name=>[name,(...args)=>current.react[name](...args)]));
  const context={ready:options.ready??true,activeProjectKey:options.key??'draft:blank',refreshProjectSelection:async()=>{calls.push(['validate']);}};
  const Component=load('src/screens/homeowner/FindWorkers.tsx',{
    react,'react/jsx-runtime':runtime,'expo-router':{useFocusEffect:fn=>h.react.useEffect(fn,[fn])},
    'react-native':{Text:'Text',View:'View',Pressable:'Pressable',ActivityIndicator:'Spinner'},'@expo/vector-icons':{Ionicons:'Icon'},
    '@/components/ui':Object.fromEntries(['Badge','Card','Field','PageHeader','Screen','SubmitButton'].map(n=>[n,n])),
    '@/context/PlanContext':{usePlan:()=>context},'@/context/ThemeContext':{useTheme:()=>theme},
    '@/services/api/workers':{searchWorkers:async params=>{calls.push(['workers',params]);return options.workers?options.workers(params):[worker(11)];}},
    '@/services/api/contractors':{searchContractors:async params=>{calls.push(['contractors',params]);return[contractor(21)];}},
    '@/services/api/projects':{
      fetchActiveDashboard:async id=>{calls.push(['dashboard',id]);return options.dashboard ? options.dashboard(id) : {project:options.project??null};},
      fetchHiringWages:async id=>{calls.push(['wages',id]);return{workers:[],contractors:[]};},
      assignWorkerToProject:async (...args)=>calls.push(['invite-worker',...args]),
      assignContractorToProject:async (...args)=>calls.push(['invite-contractor',...args]),
    },
    '@/services/api/homeownerTeam':{fetchHomeownerTeam:async id=>{calls.push(['team',id]);if(options.teamError)throw new Error('Team unavailable');return{
      recommendations:options.recommendations??null,
      pendingWorkers:calls.filter(c=>c[0]==='invite-worker'&&c[1]===id).map(c=>({workerId:c[2]})),
      pendingContractorIds:calls.filter(c=>c[0]==='invite-contractor'&&c[1]===id).map(c=>c[2]),
    };}},
    '@/utils/currency':{},'@/utils/wage':{}, '@/components/ProfilePhoto':{ProfileAvatar:'Avatar'},
    '@/components/homeowner/TeamProfileDetails':defaults('Profile'),
    '@/components/ContractorTeamDetails':defaults('Team Details'),
    '@/components/homeowner/WorkersDirectory':defaults('Directory'),
    '@/components/homeowner/TeamRecommendations':{...defaults('Recommendations'),RecommendationFacts:'Facts'},
    '@/components/homeowner/ProjectHiringPrompt':{...defaults('ProjectPrompt'),useHiringProjectPrompt:()=>({requireProject:()=>prompts++})},
  }).default;
  const render=()=>{current=h;return h.render(Component);};
  const renderCard=async node=>{const child=hooks();current=child;const result=await child.render(()=>node.type(node.props));current=h;return result;};
  return{render,renderCard,context,tree:await render(),calls,routes,prompts:()=>prompts,h};
}

test('the existing advanced browser loads unfiltered records before project hydration and exposes public profiles',async()=>{
  const app=await browser({ready:false});
  const shared=await directory({props:nodes(app.tree,'Directory')[0].props});
  assert.deepEqual(shared.calls.map(call => call[0]), ['workers', 'contractors']);
  assert.equal(nodes(shared.tree,'BuildTeamBanner').length,0);
  const card=nodes(shared.tree,'ContractorCard')[0];assert.equal(card.props.projectId,null);card.props.onView();
  let tree=await app.render();assert.equal(nodes(tree,'Profile')[0].props.member.id,21);
  assert.equal(nodes(shared.tree,'ContractorCard')[0].props.contractor.id,21);assert.equal(nodes(shared.tree,'ContractorCard')[0].props.projectId,null);
  nodes(shared.tree,'ContractorCard')[0].props.onNeedsProject();
  assert.equal(app.prompts(),1);
  assert.equal(app.calls.length,0);
});

test('Find Your Team shows only the selected project recommendation snapshot and keeps manual cards independent',async()=>{
  const match={...contractor(21),teamRoles:['Engineer','Architect'],reason:'Approved contractor team for this project.'};
  const recommendations={projectId:7,projectTitle:'Approved room repainting',planApproved:true,workers:[worker(11)],contractors:[match]};
  const app=await browser({key:'7',project:{id:7,title:'Approved room repainting',status:'active',workers:[],contractors:[]},recommendations});
  let tree=app.tree;
  const recommended=nodes(nodes(tree,'Directory')[0].props.header,'Recommendations')[0].props;
  assert.equal(recommended.data.projectId,7);assert.equal(recommended.data.contractors[0].id,21);
  assert.equal(recommended.renderContractor(match).props.recommendation.reason,match.reason);
  assert.equal(recommended.renderContractor(match).props.projectId,7);
  assert.equal(nodes(tree,'Directory')[0].props.renderWorker,undefined);
  assert.equal(nodes(tree,'Directory')[0].props.renderContractor(contractor(21)).props.recommendation,undefined);
  recommended.renderContractor(match).props.onView();tree=await app.render();assert.equal(nodes(tree,'Profile')[0].props.member.id,21);
  app.context.activeProjectKey='8';tree=await app.render();
  assert.equal(nodes(nodes(tree,'Directory')[0].props.header,'Recommendations')[0].props.data,null);
});

test('Find Your Team errors preserve manual browsing and repeated recommended/manual invitation taps share one lock',async()=>{
  const error=await browser({key:'7',project:{id:7,title:'Approved',status:'active',workers:[],contractors:[]},teamError:true});
  assert.equal(nodes(error.tree,'Directory').length,1);
  assert.equal(nodes(nodes(error.tree,'Directory')[0].props.header,'Recommendations')[0].props.failed,true);
  const match={...contractor(21),teamRoles:['Engineer']};
  const app=await browser({key:'7',project:{id:7,title:'Approved',status:'active',workers:[],contractors:[]},recommendations:{projectId:7,planApproved:true,workers:[worker(11)],contractors:[match]}});
  const a=await app.renderCard(nodes(nodes(app.tree,'Directory')[0].props.header,'Recommendations')[0].props.renderContractor(match));
  const b=await app.renderCard(nodes(app.tree,'Directory')[0].props.renderContractor(match));
  nodes(a,'AssignButton')[0].props.onPress();nodes(b,'AssignButton')[0].props.onPress();await tick();
  assert.equal(app.calls.filter(c=>c[0]==='invite-contractor').length,1);
  assert.deepEqual(app.calls.find(c=>c[0]==='invite-contractor'),['invite-contractor',7,21]);
});

test('the advanced browser enables project actions only for the exact eligible project, never a draft or completed project',async()=>{
  for(const status of ['not_started','completed','active']){
    const app=await browser({key:'7',project:{id:7,title:'Selected project',status,workers:[],contractors:[]}});
    const card=nodes(app.tree,'Directory')[0].props.renderContractor(contractor(21));
    const active=status==='active';assert.equal(card.props.projectId,active?7:null);
    assert.equal(nodes(app.tree,'Directory')[0].props.showProjectPrompt,!active);
    assert.equal(app.calls.filter(c=>c[0]==='team').length,active?1:0);assert.equal(app.calls.filter(c=>c[0]==='wages').length,active?1:0);
    assert.ok(app.calls.filter(c=>['dashboard','team','wages'].includes(c[0])).every(c=>c[1]===7));
  }
});

test('old project responses cannot enable invitations after the selected project changes',async()=>{
  const old=deferred();const app=await browser({key:'7',dashboard:id=>id===7?old.promise:Promise.resolve({project:{id:8,title:'New',status:'active',workers:[],contractors:[]}})});
  app.context.activeProjectKey='8';let tree=await app.render();
  old.resolve({project:{id:7,title:'Old',status:'active',workers:[],contractors:[]}});tree=await app.render();
  assert.equal(nodes(tree,'Directory')[0].props.renderContractor(contractor(21)).props.projectId,8);
  assert.equal(app.calls.some(c=>c[0]==='team'&&c[1]===7),false);
  app.h.unmount();
});

test('standalone contractor invitations retain project, pending state and profile actions',async()=>{
  const app=await browser({key:'7',project:{id:7,title:'Current',status:'active',workers:[],contractors:[]}});
  const card=nodes(await app.render(),'Directory')[0].props.renderContractor(contractor(21));
  const rendered=await app.renderCard(card);
  await nodes(rendered,'AssignButton')[0].props.onPress();
  assert.deepEqual(app.calls.find(call=>call[0]==='invite-contractor'),['invite-contractor',7,21]);
  assert.equal(app.calls.some(call=>call[0]==='invite-worker'),false);
  assert.equal(nodes(await app.render(),'Directory')[0].props.renderContractor(contractor(21)).props.pending,true);
  card.props.onView();
  assert.equal(nodes(await app.render(),'Profile')[0].props.member.id,21);
  assert.equal(app.context.activeProjectKey,'7');
});

test('fresh PandAI directory entries remount local filters without changing project context or the Workers tab',()=>{
  const context={activeProjectKey:'7',ready:true};let directorySession='first';
  const Route=load('src/app/(app)/homeowner/find-team.tsx',{'react/jsx-runtime':runtime,'expo-router':{useLocalSearchParams:()=>({directorySession})},'@/context/PlanContext':{usePlan:()=>context},'@/screens/homeowner/FindWorkers':defaults('Browse')}).default;
  const first=Route();directorySession='second';assert.notEqual(Route().key,first.key);assert.equal(context.activeProjectKey,'7');
});

test('the reused directory preserves theme surfaces and restores all skilled workers when drawer filters are cleared',async()=>{
  for(const card of ['#fff','#1c222b']){
    const app=await directory({workersOnly:true,theme:{...theme,chrome:{...theme.chrome,card}}});
    assert.equal(nodes(app.tree,'Button').find(n=>n.props.accessibilityLabel==='Filter workers').props.style.backgroundColor,card);
    let drawer=await openFilters(app);drawer.props.onApply({specialty:'Mason',skills:[],minRate:'',maxRate:''});drawer.props.onClose();
    assert.deepEqual(nodes(await app.render(),'Identity').map(n=>n.props.person.id),[11]);
    drawer=await openFilters(app);drawer.props.onClear();drawer.props.onClose();
    assert.deepEqual(nodes(await app.render(),'Identity').map(n=>n.props.person.id),[11,12]);
  }
});

test('adding project-management sections keeps contractor recommendations above worker browsing',async()=>{
  const props={beforeBanner:null,children:null,showProjectPrompt:true};
  const app=await directory({props,contractors:async()=>[contractor(21,{photoUrl:'/api/account/photo/21/saved.jpg'})]});
  assert.equal(nodes(app.tree,'Screen').length,1);assert.deepEqual(app.calls.map(c=>c[0]),['workers','contractors']);
  props.beforeBanner={type:'Overview',props:{children:'Team Overview'}};
  props.children={type:'Management',props:{children:['Pending Applications','Current Team','Recommended Contractors']}};
  props.showProjectPrompt=false;
  const tree=await app.render();
  assert.deepEqual(app.calls.map(c=>c[0]),['workers','contractors'],'project sections do not remount or refetch the directory');
  assert.equal(nodes(tree,'Screen').length,1);assert.equal(nodes(tree,'Overview').length,1);assert.equal(nodes(tree,'Management').length,1);
  assert.equal(nodes(tree,'Avatar')[0].props.url,'/api/account/photo/21/saved.jpg');
  assert.ok(text(tree).indexOf('Explore Contractors')<text(tree).indexOf('Pending Applications'));
  assert.ok(text(tree).indexOf('Recommended Contractors')<text(tree).indexOf('Explore Skilled Workers'));
});
