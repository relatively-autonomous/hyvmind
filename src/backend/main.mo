import Text "mo:core/Text";
import Char "mo:core/Char";
import List "mo:core/List";
import Array "mo:core/Array";
import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Nat32 "mo:core/Nat32";
import Nat64 "mo:core/Nat64";
import Int "mo:core/Int";
import Time "mo:core/Time";
import Principal "mo:core/Principal";
import Iter "mo:core/Iter";
import Order "mo:core/Order";
import Set "mo:core/Set";
import Blob "mo:core/Blob";
import Random "mo:core/Random";
import Nat8 "mo:core/Nat8";
import Error "mo:core/Error";


import AccessControl "mo:caffeineai-authorization/access-control";
import MixinAuthorization "mo:caffeineai-authorization/MixinAuthorization";
import Runtime "mo:core/Runtime";
import Debug "mo:core/Debug";
import Float "mo:core/Float";
import Migration "Migration";
import EvmRecovery "EvmRecovery";
import Sha3 "mo:sha3/lib";

(with migration = Migration.migration)
actor {
  // Type Aliases
  type NodeId = Text;
  type Directionality = { #none; #unidirectional; #bidirectional };
  type Tag = Text;
  type BuzzScore = Int;
  let BUZZ_DECIMALS : Int = 10;
  type TrustScore = Int;
  let TRUST_DECIMALS : Int = 10_000_000;
  type BuzzTransaction = {
    amount : Int;
    timestamp : Int;
    publishedGraphId : Text;
  };
  type NodeContribution = {
    payers : List.List<(Principal, Int)>;
  };
  type ContributionEntry = {
    id : Text;
    nodeId : NodeId;
    payer : Principal;
    buzzAmount : Int;
    description : Text;
  };
  type CreditedContribution = {
    contributionId : Text;
    description : Text;
    payer : Principal;
    buzzAmount : Int;
    earned : Int;
    saveCount : Nat;
  };
  type TrustTransaction = {
    saver : Principal;
    savedAt : Int;
    saveNumber : Nat;
    totalBuzzCost : Int;
    earned : Int;
    contributionIds : [Text];
    contributionDetails : [CreditedContribution];
  };
  type SaveResult = {
    #ok : { contributions : [CreditedContribution] };
    #noNewTrust : { reason : Text };
    #selfAuthor : { message : Text };
    #err : Text;
  };
  type ContributionView = {
    id : Text;
    nodeId : NodeId;
    description : Text;
    payer : Principal;
    buzzAmount : Int;
    alreadyCredited : Bool;
    isFromExtension : Bool;
    extensionIndex : ?Nat;
  };
  let HEX_CHARS : [Text] = ["0","1","2","3","4","5","6","7","8","9","a","b","c","d","e","f"];

  type ExtensionEntry = {
    extendedAt : Time.Time;
    extendedBy : Principal;
    extendedByName : Text;
    addedNodes : Nat;
    addedEdges : Nat;
    addedHierarchyEdges : Nat;
    addedAttributes : Nat;
    addedSources : ?Nat;
    comment : Text;
    baseExtensionIndex : ?Nat;
  };

  type PublishedSourceGraphMeta = {
    id : Text;
    name : Text;
    creator : Principal;
    creatorName : Text;
    publishedAt : Time.Time;
    nodeCount : Nat;
    edgeCount : Nat;
    hierarchyEdgeCount : Nat;
    attributeCount : Nat;
    sourcesCount : ?Nat;
    extensionLog : [ExtensionEntry];
    artworkDataUrl : ?Text;
    terrainParams : ?Text;
    authors : [Text];
    comment : Text;
  };

  // A signature-verified EVM wallet bound to an Internet Identity principal.
  // `lastNonce` is the signed message, stored to prevent replay of the same
  // signature.
  type WalletLink = {
    wallet : Text;
    linkedAt : Time.Time;
    lastNonce : Text;
  };

  // A Juicebox funding project created for a published graph (1:1 by graph id).
  type JuiceboxProject = {
    projectId : Nat;
    chainId : Nat;
    launchedBy : Principal;
    launchedAt : Time.Time;
    ownerWallet : Text;
  };

  type JuiceboxProjectView = {
    publishedGraphId : Text;
    projectId : Nat;
    chainId : Nat;
    launchedBy : Principal;
    launchedAt : Time.Time;
    ownerWallet : Text;
  };

  type VoxelBlockEdit = {
    x : Nat;
    y : Nat;
    z : Nat;
    v : Nat8;
  };

  type VoxelGraffiti = {
    id : Text;
    text : Text;
    blocks : [{ x : Nat; y : Nat; z : Nat; face : [Int] }];
  };

  type VoxelWorldEdits = {
    blockEdits : Map.Map<Text, Nat8>;
    graffiti : Map.Map<Text, VoxelGraffiti>;
  };

  type VoxelWeightChange = {
    graffitiId : Text;
    nodeId : Text;
    delta : Int;
  };

  // Protective boxes over blocks. While hp > 0, blocks inside the box are
  // shielded: spade hits the shield (hp--) instead of the block, and build /
  // new graffiti / weight-subtract are blocked. hp = points invested / 5.
  type VoxelShield = {
    id : Text;
    x0 : Nat;
    y0 : Nat;
    z0 : Nat;
    x1 : Nat;
    y1 : Nat;
    z1 : Nat;
    hp : Nat;
  };

  type VoxelNodeWeight = {
    nodeId : Text;
    weight : Nat;
    graffiti : [{ id : Text; text : Text; weight : Nat }];
  };

  type BuzzSecretRecord = {
    points : Int;
    createdAt : Int;
    expiresAt : Int;
    isUsed : Bool;
  };

  // Weighted types for deduplication
  type WeightedValue = {
    value : Text;
    weight : Nat;
  };

  type WeightedAttribute = {
    key : Text;
    weightedValues : [WeightedValue];
  };

  type SourceRef = {
    name : Text;
    url : Text;
  };

  type ContentVersion = {
    content : Text;
    contributor : Principal;
    timestamp : Time.Time;
  };

  // Node Types
  type Timestamps = {
    createdAt : Time.Time;
  };

  type Curation = {
    id : NodeId;
    name : Text;
    creator : Principal;
    customAttributes : [WeightedAttribute];
    sources : [SourceRef];
    timestamps : Timestamps;
  };

  type Swarm = {
    id : NodeId;
    name : Text;
    tags : [Tag];
    parentCurationId : NodeId;
    creator : Principal;
    customAttributes : [WeightedAttribute];
    sources : [SourceRef];
    timestamps : Timestamps;
    forkSource : ?NodeId;
    forkPrincipal : ?Principal;
  };

  type Location = {
    id : NodeId;
    title : Text;
    customAttributes : [WeightedAttribute];
    sources : [SourceRef];
    parentSwarmId : NodeId;
    creator : Principal;
    timestamps : Timestamps;
  };

  type LawToken = {
    id : NodeId;
    tokenLabel : Text;
    parentLocationId : NodeId;
    creator : Principal;
    customAttributes : [WeightedAttribute];
    sources : [SourceRef];
    timestamps : Timestamps;
  };

  type InterpretationToken = {
    id : NodeId;
    title : Text;
    contentVersions : [ContentVersion];
    parentLawTokenId : NodeId;
    customAttributes : [WeightedAttribute];
    sources : [SourceRef];
    creator : Principal;
    timestamps : Timestamps;
  };

  // User Types
  type UserProfile = {
    name : Text;
    socialUrl : ?Text;
    affiliation : ?Text;
    identifier : ?Text;
  };

  // Stored profile (Candid-facing UserProfile minus the extra fields, kept
  // structurally unchanged so the userProfiles stable type does not change).
  type StoredProfile = {
    name : Text;
    socialUrl : ?Text;
  };

  type ProfileExtras = {
    affiliation : ?Text;
    identifier : ?Text;
  };

  type SearchResult = {
    id : NodeId;
    nodeType : Text;
    name : Text;
    parentContext : ?Text;
  };

  type BuzzLeaderboardEntry = {
    principal : Principal;
    profileName : ?Text;
    score : BuzzScore;
  };

  type MemberEntry = {
    name : Text;
    online : Bool;
  };

  // Graph Types for visualization
  type GraphNode = {
    id : NodeId;
    nodeType : Text;
    tokenLabel : Text;
    jurisdiction : ?Text;
    parentId : ?NodeId;
    children : [GraphNode];
    customAttributes : [WeightedAttribute];
    sources : [SourceRef];
  };

  type GraphEdge = {
    source : NodeId;
    target : NodeId;
    edgeLabel : Text;
    directionality : Directionality;
  };

  type GraphData = {
    curations : [Curation];
    swarms : [Swarm];
    locations : [Location];
    lawTokens : [LawToken];
    interpretationTokens : [InterpretationToken];
    rootNodes : [GraphNode];
    edges : [GraphEdge];
    sources : [SourceRef];
  };

  type PublishedGraphSlice = {
    curations : [Curation];
    swarms : [Swarm];
    locations : [Location];
    lawTokens : [LawToken];
    interpretationTokens : [InterpretationToken];
    edges : [GraphEdge];
    nextCursor : ?Nat;
  };

  // OwnedGraphData type for only caller-owned nodes
  type OwnedGraphData = {
    curations : [Curation];
    swarms : [Swarm];
    locations : [Location];
    lawTokens : [LawToken];
    interpretationTokens : [InterpretationToken];
    edges : [GraphEdge];
  };



  // Source graph edge with weighted labels
  type SourceGraphEdge = {
    source : NodeId;
    target : NodeId;
    weightedLabels : [WeightedValue];
    directionality : Directionality;
  };

  // Input types for publishing
  type SourceGraphNodeInput = {
    id : ?Text;
    name : Text;
    nodeType : Text;
    jurisdiction : ?Text;
    tags : [Text];
    content : ?Text;
    parentName : ?Text;
    attributes : [(Text, [Text])];
    sources : [SourceRef];
  };

  type SourceGraphEdgeInput = {
    sourceName : Text;
    targetName : Text;
    edgeLabel : Text;
    bidirectional : Bool;
  };

  type PublishSourceGraphInput = {
    nodes : [SourceGraphNodeInput];
    edges : [SourceGraphEdgeInput];
  };

  type PublishResult = {
    #success : { message : Text };
    #noChanges;
    #error : Text;
  };

  // Preview and commit types
  type AttributeChange = {
    key : Text;
    oldValues : [WeightedValue];
    newValues : [Text];
    newWeightedValues : [WeightedValue];
  };

  type NodeOperation = {
    nodeType : Text;
    localName : Text;
    backendId : ?NodeId;
    parentName : ?Text;
    action : { #create; #update : [AttributeChange] };
    attributes : [(Text, [Text])];
    sourceChanges : [SourceRef];
  };

  type EdgeOperation = {
    sourceName : Text;
    targetName : Text;
    sourceId : ?NodeId;
    targetId : ?NodeId;
    action : { #create; #update : { newLabels : [Text] } };
    labels : [Text];
    bidirectional : Bool;
  };

  type PublishPreviewResult = {
    nodeOperations : [NodeOperation];
    edgeOperations : [EdgeOperation];
    summary : {
      nodesToCreate : Nat;
      nodesToUpdate : Nat;
      edgesToCreate : Nat;
      edgesToUpdate : Nat;
      hierarchyEdgesToCreate : Nat;
      attributesAdded : Nat;
      sourcesAdded : Nat;
    };
    buzzCost : Int;
    targetPublishedGraphId : ?Text;
    baseExtensionIndex : ?Nat;
  };

  type PublishCommitResult = {
    #success : {
      nodeMappings : [(Text, NodeId)];
      message : Text;
      publishedSourceGraphId : ?Text;
      buzzCost : Int;
    };
    #error : {
      message : Text;
      failedAt : ?{ nodeType : Text; name : Text };
    };
  };

  // Staged (chunked) publish types for large graphs
  type StagedPublishPreview = {
    summary : {
      nodesToCreate : Nat;
      nodesToUpdate : Nat;
      edgesToCreate : Nat;
      edgesToUpdate : Nat;
      hierarchyEdgesToCreate : Nat;
      attributesAdded : Nat;
      sourcesAdded : Nat;
    };
    buzzCost : Int;
    perTypeCreates : {
      curation : Nat;
      swarm : Nat;
      location : Nat;
      lawEntity : Nat;
      interpEntity : Nat;
    };
    nodeOperationCount : Nat;
    edgeOperationCount : Nat;
    nodeOpsWithAttributesCount : Nat;
    nodeOpsWithSourcesCount : Nat;
    targetPublishedGraphId : ?Text;
    baseExtensionIndex : ?Nat;
  };

  type StagedNodeOpsPage = {
    ops : [NodeOperation];
    nextOffset : Nat;
  };

  type StagedEdgeOpsPage = {
    ops : [EdgeOperation];
    nextOffset : Nat;
  };

  type StagedMappingsPage = {
    mappings : [(Text, NodeId)];
    nextOffset : Nat;
  };

  type StagedPublishCommitResult = {
    #success : {
      message : Text;
      publishedSourceGraphId : ?Text;
      buzzCost : Int;
      nodeMappingCount : Nat;
    };
    #error : {
      message : Text;
      failedAt : ?{ nodeType : Text; name : Text };
    };
  };

  type PublishStagingResult = {
    #ok;
    #err : Text;
  };

  type PublishStaging = {
    owner : Principal;
    createdAt : Int;
    bytes : Nat;
    nodes : List.List<SourceGraphNodeInput>;
    edges : List.List<SourceGraphEdgeInput>;
    mappings : List.List<(Text, NodeId)>;
    preview : ?PublishPreviewResult;
    commitMappings : ?[(Text, NodeId)];
  };

  // ── xyz Write Channel Types ─────────────────────────────────────────────────

  type XyzRef = {
    ref : Text;
    nodeType : ?Text;
  };

  type XyzPathNode = {
    ref : Text;
    nodeType : Text;
    name : Text;
    parentRef : ?XyzRef;
    tags : [Text];
    attributes : [(Text, [Text])];
    sources : [SourceRef];
  };

  type XyzCitation = {
    target : XyzRef;
    edgeLabel : Text;
    bidirectional : Bool;
  };

  type XyzPostInput = {
    apiVersion : Nat;
    title : Text;
    content : Text;
    parentLaw : XyzRef;
    ancestors : [XyzPathNode];
    citations : [XyzCitation];
  };

  type XyzPathCreator = {
    appPrincipal : Principal;
    displayName : ?Text;
    linked : Bool;
  };

  type XyzNodePlan = {
    ref : Text;
    nodeType : Text;
    name : Text;
    parentId : ?NodeId;
    path : [Text];
    pathText : Text;
    owner : ?Principal;
    cost : Int;
    line : Text;
  };

  type XyzEdgePlan = {
    targetId : NodeId;
    targetType : Text;
    edgeLabel : Text;
    bidirectional : Bool;
    cost : Int;
    line : Text;
  };

  type XyzConflict = {
    severity : { #block; #warn };
    kind : Text;
    line : Text;
  };

  type XyzPlan = {
    rootCuration : Text;
    publishedGraphId : ?Text;
    revision : Nat;
    creates : Nat;
    cost : Int;
    costText : Text;
    balance : Int;
    balanceText : Text;
    nodes : [XyzNodePlan];
    edges : [XyzEdgePlan];
    conflicts : [XyzConflict];
    pathCreators : [XyzPathCreator];
    lines : [Text];
    digest : Text;
  };

  type XyzCommitOk = {
    publishedGraphId : Text;
    revision : Nat;
    cost : Int;
    costText : Text;
    interpNodeId : NodeId;
    path : [Text];
    nodes : [{ ref : Text; nodeId : NodeId; path : [Text] }];
  };

  type XyzErrKind = { #malformed; #internal };

  type XyzPreviewResult = {
    #ready : { message : Text; plan : XyzPlan };
    #insufficient : { message : Text; plan : XyzPlan; topUpPath : Text };
    #blocked : { message : Text; plan : XyzPlan; pathCreators : [XyzPathCreator]; reason : Text };
    #throttled : { retryAfterMs : Nat };
    #notLinked : { writerXyz : Principal; message : Text };
    #err : { kind : XyzErrKind; message : Text };
  };

  type XyzCommitResult = {
    #ok : XyzCommitOk;
    #stale : { message : Text; plan : XyzPlan };
    #insufficient : { message : Text; plan : XyzPlan; topUpPath : Text };
    #blocked : { message : Text; plan : XyzPlan; pathCreators : [XyzPathCreator]; reason : Text };
    #conflict : { message : Text };
    #notLinked : { writerXyz : Principal; message : Text };
    #err : { kind : XyzErrKind; message : Text };
  };

  type XyzWriteRecord = {
    owner : Principal;
    xyz : Principal;
    writeId : Text;
    digest : Text;
    cost : Int;
    result : XyzCommitOk;
    createdAt : Time.Time;
  };

  type XyzOriginEntry = {
    writerApp : Principal;
    writerXyz : Principal;
    writeId : Text;
    at : Time.Time;
    nodes : Nat;
    cost : Int;
  };

  type XyzResolvedNode = {
    ref : Text;
    nodeType : Text;
    name : Text;
    nodeId : NodeId;
    parentId : ?NodeId;
    path : [Text];
    tags : [Text];
    attributes : [(Text, [Text])];
    sources : [SourceRef];
    cost : Int;
  };

  type XyzResolved = {
    newNodes : [XyzResolvedNode];       // root-first, excludes the interp
    interp : XyzResolvedNode;
    citations : [{ targetId : NodeId; edgeLabel : Text; bidirectional : Bool }];
    rootCurationId : ?NodeId;            // existing root (null when the root is new)
    rootCurationName : Text;
    publishedGraphId : ?Text;
    revision : Nat;
    cost : Int;
  };

  type XyzPlanOutcome = {
    plan : XyzPlan;
    resolved : XyzResolved;
    blockedReason : ?Text;
  };

  type XyzPlanAttempt = {
    #ok : XyzPlanOutcome;
    #malformed : Text;
  };

  type XyzSeed = {
    existingId : ?NodeId;
    nodeType : Text;
    name : Text;
    parentId : ?NodeId;
    newRef : ?Text;
    parentRef : ?XyzRef;
    tags : [Text];
    attributes : [(Text, [Text])];
    sources : [SourceRef];
  };

  // ── Chat Types ──────────────────────────────────────────────────────────────

  type ChatMessage = {
    sender : Principal;
    senderName : Text;
    timestamp : Int;
    text : Text;
  };

  type ChatChannel = {
    id : Text;
    name : Text;
    isSubchannel : Bool;
    parentCuration : ?Text;
    members : List.List<Principal>;
    messages : List.List<ChatMessage>;
    unreadCounts : Map.Map<Principal, Nat>;
  };

  type ChatChannelSummary = {
    id : Text;
    name : Text;
    isSubchannel : Bool;
    parentCuration : ?Text;
    unreadCount : Nat;
  };

  // ── Forum Types ───────────────────────────────────────────────────────────────

  type ForumVote = {
    voter : Principal;
    vote : Int; // 1 = upvote, -1 = downvote
  };

  type ForumReply = {
    id : Text;
    author : Principal;
    authorName : Text;
    text : Text;
    createdAt : Int;
    var votes : List.List<ForumVote>;
  };

  type ForumPost = {
    id : Text;
    title : Text;
    content : Text;
    author : Principal;
    authorName : Text;
    tags : List.List<Text>;
    createdAt : Int;
    var votes : List.List<ForumVote>;
    var replies : List.List<ForumReply>;
    var nextReplyId : Nat;
  };

  type ForumPostSummary = {
    id : Text;
    title : Text;
    author : Principal;
    authorName : Text;
    tags : [Text];
    createdAt : Int;
    upvotes : Nat;
    downvotes : Nat;
    replyCount : Nat;
    userVote : ?Int;
  };

  type ForumPostDetail = {
    id : Text;
    title : Text;
    content : Text;
    author : Principal;
    authorName : Text;
    tags : [Text];
    createdAt : Int;
    upvotes : Nat;
    downvotes : Nat;
    userVote : ?Int;
    replies : [ForumReplyDetail];
  };

  type ForumReplyDetail = {
    id : Text;
    author : Principal;
    authorName : Text;
    text : Text;
    createdAt : Int;
    upvotes : Nat;
    downvotes : Nat;
    userVote : ?Int;
  };

  // ── Telegram Bridge Types ────────────────────────────────────────────────────

  type TelegramConfig = {
    encryptedBotToken : Blob;
    encryptedChatId : Blob;
    updatedAt : Nat64;
    updatedBy : Principal;
  };

  type TutorialQuestion = {
    name : Text;
    contact : ?Text;
    question : Text;
    submittedAt : Int;
  };

  // ── Blog Types ───────────────────────────────────────────────────────────────

  type BlogPasswordConfig = {
    salt : Blob;
    hash : Blob;
    ciphertext : Blob;
    updatedAt : Nat64;
    updatedBy : Principal;
  };

  type BlogPostMeta = {
    id : Text;
    title : Text;
    author : Text;
    published : Text;
    lastEdited : Text;
  };

  // Full on-chain post: metadata + HTML body + optional banner image.
  type BlogPostRecord = {
    meta : BlogPostMeta;
    html : Blob;
    banner : ?Blob;
  };

  type BlogPostContent = {
    html : Blob;
    banner : ?Blob;
  };

  // ── Backend State
  var curationMap = Map.empty<NodeId, Curation>();
  var swarmMap = Map.empty<NodeId, Swarm>();
  var locationMap = Map.empty<NodeId, Location>();
  var lawTokenMap = Map.empty<NodeId, LawToken>();
  var interpretationTokenMap = Map.empty<NodeId, InterpretationToken>();
  var userProfiles = Map.empty<Principal, StoredProfile>();
  var userProfileExtras = Map.empty<Principal, ProfileExtras>();
  var userLastSeen = Map.empty<Principal, Int>();
  var buzzScores = Map.empty<Principal, BuzzScore>();
  var buzzSecrets = Map.empty<Text, BuzzSecretRecord>();
  let accessControlState = AccessControl.initState();
  include MixinAuthorization(accessControlState);
  var existingAdmins : [Principal] = [];
  var archivedNodes = Map.empty<NodeId, ()>();

  // New explicit edge storage for source graph edges (weighted labels)
  var sourceEdges = Map.empty<NodeId, List.List<SourceGraphEdge>>();

  // Published source graph metadata
  var publishedSourceGraphs = Map.empty<Text, PublishedSourceGraphMeta>();

  // Transient staging for chunked publish uploads (contents are disposable and
  // intentionally cleared on upgrade / expiry).
  transient var publishStaging = Map.empty<Text, PublishStaging>();
  transient var publishStagingCounter : Nat = 0;
  let PUBLISH_STAGING_TTL : Int = 30 * 60 * 1_000_000_000;
  let PUBLISH_STAGING_MAX_ACTIVE : Nat = 8;
  let PUBLISH_STAGING_MAX_BYTES : Nat = 50_000_000;
  let PUBLISH_STAGING_PAGE_BUDGET : Nat = 400_000;
  let PUBLISH_STAGING_MAX_PAGE_OPS : Nat = 800;
  let PUBLISH_STAGING_MAX_NODES : Nat = 100_000;
  let PUBLISH_STAGING_MAX_EDGES : Nat = 200_000;
  let PUBLISH_STAGING_MAX_MAPPINGS : Nat = 100_000;

  // Content version per published graph. Kept in a separate map so the stable
  // PublishedSourceGraphMeta type is unchanged (no migration). The public API
  // exposes it as `revision`; caches key on (id, revision), not publishedAt.
  var publishedGraphRevisions = Map.empty<Text, Nat>();
  var publishedGraphBuzzMetrics = Map.empty<Text, { cumulativeBuzzSpent : Int; extensionCount : Nat }>();
  var trustScores = Map.empty<Principal, TrustScore>();
  var buzzTransactions = Map.empty<Principal, List.List<BuzzTransaction>>();
  var graphSavers = Map.empty<Text, List.List<Principal>>();
  var publishedNodeContributions = Map.empty<Text, Map.Map<NodeId, NodeContribution>>();
  var trustTransactions = Map.empty<Principal, List.List<TrustTransaction>>();

  // Per-graph contribution registry: graphId -> [ContributionEntry]
  var graphContributionList = Map.empty<Text, [ContributionEntry]>();
  // Per-contribution save tracking: graphId -> contributionId -> [savers]
  var contributionSavers = Map.empty<Text, Map.Map<Text, List.List<Principal>>>();
  // Per-user credited contribution IDs: graphId -> userPrincipal -> Set<contributionId>
  var userContributionCredits = Map.empty<Text, Map.Map<Principal, Set.Set<Text>>>();

  // EVM wallet <-> principal links (signature-verified, one wallet per principal)
  var walletLinks = Map.empty<Principal, WalletLink>();
  // Published graph -> its Juicebox funding project (1:1, keyed by graph id)
  var juiceboxProjects = Map.empty<Text, JuiceboxProject>();

  // Maps curationId → publishedSourceGraphId (avoids stable type change on Curation)
  var curationToPublishedGraphId = Map.empty<NodeId, Text>();

  // Chat channels — keyed by curation name (top-level) or "curationName@swarmName" (sub-channel)
  var chatChannels = Map.empty<Text, ChatChannel>();

  // Forum — keyed by post ID
  var forumPosts = Map.empty<Text, ForumPost>();
  var nextForumId : Nat = 0;
  var nextReplyId : Nat = 0;

  // ── Voxel world state (per published graph name) ─────────────────────────────
  var voxelWorldEdits = Map.empty<Text, VoxelWorldEdits>();

  // Graphite weights: graffiti↔interpretation-node links (key = graffitiId <SEP> interpNodeId).
  // Kept in a separate map to avoid a stable-type change on VoxelWorldEdits.
  let VOXEL_WEIGHT_SEP : Text = Text.fromChar(Char.fromNat32(1));
  var voxelWorldWeights = Map.empty<Text, Map.Map<Text, Nat>>();

  // Protective shields (world name -> shieldId -> shield). Also a separate map
  // so the VoxelWorldEdits/VoxelWorldWeights stable types stay unchanged.
  var voxelWorldShields = Map.empty<Text, Map.Map<Text, VoxelShield>>();

  // Telegram bridge config (encrypted)
  var telegramConfig : ?TelegramConfig = null;

  // Blog password gate (salt + sha-256 digest + admin-recovery IBE ciphertext)
  var blogPasswordConfig : ?BlogPasswordConfig = null;

  // Blog posts stored on-chain (HTML body + optional banner), served only to
  // callers who present the correct blog-password digest.
  var blogPosts : [BlogPostRecord] = [];

  // ── HTTP API State ───────────────────────────────────────────────────────────

  // Per-user API keys: principal → key and reverse lookup key → principal
  var apiKeysByPrincipal = Map.empty<Principal, Text>();
  var principalByApiKey = Map.empty<Text, Principal>();

  // Per-key rate limiting counters
  var apiRateLimitCounts = Map.empty<Text, Nat>();
  var apiRateLimitWindowStarts = Map.empty<Text, Int>();
  // ── Plugin Binding State ─────────────────────────────────────────────────────

  // Pending plugin bindings: userPrincipal → [pluginPubKey] awaiting approval
  var pendingPluginBindings = Map.empty<Principal, List.List<Principal>>();

  // Active plugin bindings: pluginPubKey → userPrincipal (bound)
  var pluginBindings = Map.empty<Principal, Principal>();

  // Notes import data: userPrincipal → json blob from Obsidian plugin
  var notesImports = Map.empty<Principal, Text>();

  // Vault push data: userPrincipal → json blob destined for Obsidian vault
  var vaultPushData = Map.empty<Principal, Text>();

  // ── xyz Principal Link State ────────────────────────────────────────────────

  // A code is a bearer token proving the app side of a link. It is bound to the
  // app principal that requested it and consumed by the xyz backend.
  type LinkCodeStatus = { #pending; #used : Principal };

  type LinkCode = {
    owner : Principal;      // app principal that requested the code
    createdAt : Time.Time;
    expiresAt : Time.Time;
    status : LinkCodeStatus;
  };

  type PrincipalLink = {
    appPrincipal : Principal;
    xyzPrincipal : Principal;
    linkedAt : Time.Time;
  };

  var linkCodes = Map.empty<Text, LinkCode>();

  // Two directional maps, not one symmetric map: the direction of authorization
  // is explicit in the types and cannot be reversed by accident.
  var linksByApp = Map.empty<Principal, PrincipalLink>();  // P_hv  -> link
  var xyzToApp = Map.empty<Principal, Principal>();        // P_xyz -> P_hv

  // Allowlisted xyz backend canisters. Seeded with the deployed xyz backend;
  // admins flip it with setXyzBackendPrincipal when that canister changes.
  var xyzBackendPrincipals =
    Map.singleton(Principal.fromText("2xtge-siaaa-aaaan-q6y3a-cai"), true);

  // Per-caller guard for beginLink, which awaits Random.blob() before mutating.
  var linkOps = Map.empty<Principal, Bool>();

  let LINK_CODE_TTL : Int = 600_000_000_000;           // 10 minutes
  let LINK_CODE_RETENTION : Int = 86_400_000_000_000;  // 24 hours
  let MAX_PENDING_CODES : Nat = 3;
  let MAX_OUTSTANDING_CODES : Nat = 5_000;             // global backstop

  // ── xyz Write Channel State ─────────────────────────────────────────────────

  // Committed write results, retained indefinitely for idempotent retries.
  // Key: writerXyz # writeId.
  var xyzWrites = Map.empty<Text, XyzWriteRecord>();

  // Provenance per published graph, capped at MAX_XYZ_ORIGINS entries.
  var xyzWriteOrigins = Map.empty<Text, [XyzOriginEntry]>();

  // Preview throttle, keyed by the linked app principal.
  var lastXyzPreviewAt = Map.empty<Principal, Int>();

  let MAX_XYZ_ANCESTORS : Nat = 4;
  let MAX_XYZ_CITATIONS : Nat = 20;
  let MAX_XYZ_TITLE : Nat = 200;
  let MAX_XYZ_CONTENT : Nat = 20_000;
  let MAX_XYZ_NAME : Nat = 200;
  // Retained as a stable field until the next deploy introduces the migration
  // chain. No longer read: social policy (mutuals, vouching, governance) lives
  // in xyz; this backend enforces structure only.
  let MAX_XYZ_FOLLOWS : Nat = 500;
  let MAX_XYZ_ORIGINS : Nat = 100;
  let XYZ_PREVIEW_COOLDOWN : Int = 2_000_000_000;      // 2 seconds
  let XYZ_TOP_UP_PATH : Text = "/?settings=wallet&redeem=1";

  // Tutorial questions submitted by visitors
  var tutorialQuestions : [TutorialQuestion] = [];


  module LawToken {
    public func compareByTokenLabel(t1 : LawToken, t2 : LawToken) : Order.Order {
      Text.compare(t1.tokenLabel, t2.tokenLabel);
    };
  };

  module Curation {
    public func compareByName(c1 : Curation, c2 : Curation) : Order.Order {
      Text.compare(c1.name, c2.name);
    };
  };

  module Swarm {
    public func compareByName(s1 : Swarm, s2 : Swarm) : Order.Order {
      Text.compare(s1.name, s2.name);
    };
  };

  module Location {
    public func compareByTitle(a1 : Location, a2 : Location) : Order.Order {
      Text.compare(a1.title, a2.title);
    };
  };

  // Addition: Get archived node IDs
  public query ({ caller }) func getArchivedNodeIds() : async [NodeId] {
    archivedNodes.keys().toArray();
  };

  // Allow any authenticated user to archive their own nodes.
  public shared ({ caller }) func archiveNode(nodeId : NodeId) : async () {
    if (caller.isAnonymous()) {
      Runtime.trap("Unauthorized: Only authenticated users can archive nodes");
    };

    archivedNodes.add(nodeId, ());
  };

  public query ({ caller }) func isNodeArchived(nodeId : NodeId) : async Bool {
    archivedNodes.containsKey(nodeId);
  };

  func getNodeName(id : NodeId) : Text {
    switch (curationMap.get(id)) { case (?c) { return c.name }; case (null) {} };
    switch (swarmMap.get(id)) { case (?s) { return s.name }; case (null) {} };
    switch (locationMap.get(id)) { case (?l) { return l.title }; case (null) {} };
    switch (lawTokenMap.get(id)) { case (?lt) { return lt.tokenLabel }; case (null) {} };
    switch (interpretationTokenMap.get(id)) { case (?it) { return it.title }; case (null) {} };
    id
  };

  func contributionExtensionIndex(id : Text) : ?Nat {
    if (not id.startsWith(#text "e")) { return null };
    let parts = id.split(#char ':').toArray();
    if (parts.size() == 0) { return null };
    switch (parts[0].stripStart(#text "e")) {
      case (?s) { Nat.fromText(s) };
      case (null) { null };
    };
  };

  func noteMatchedExistingNode(
    nodeId : NodeId,
    publishedGraphId : ?Text,
    matched : Set.Set<NodeId>
  ) {
    switch (publishedGraphId) {
      case (?pid) {
        if (belongsToPublishedGraph(nodeId, pid)) { matched.add(nodeId) };
      };
      case (null) {};
    };
  };

  // Highest extension index among nodes copied from an existing published
  // graph that were created by one of its extensions. "Created ..." entries
  // only: edge contributions reuse the source node id and must not count.
  func computeBaseExtensionIndex(
    publishedGraphId : Text,
    matched : Set.Set<NodeId>
  ) : ?Nat {
    let existingExtCount = switch (publishedSourceGraphs.get(publishedGraphId)) {
      case (?meta) { meta.extensionLog.size() };
      case (null) { 0 };
    };
    var base : ?Nat = null;
    if (existingExtCount > 0) {
      switch (graphContributionList.get(publishedGraphId)) {
        case (?entries) {
          for (entry in entries.values()) {
            if (matched.contains(entry.nodeId) and entry.description.startsWith(#text "Created ")) {
              switch (contributionExtensionIndex(entry.id)) {
                case (?idx) {
                  if (idx < existingExtCount) {
                    base := switch (base) {
                      case (null) { ?idx };
                      case (?cur) { if (idx > cur) { ?idx } else { ?cur } };
                    };
                  };
                };
                case (null) {};
              };
            };
          };
        };
        case (null) {};
      };
    };
    base;
  };

  func migrateGraphContributions(graphId : Text) {
    switch (publishedNodeContributions.get(graphId)) {
      case (null) {};
      case (?nodeContribMap) {
        switch (graphContributionList.get(graphId)) {
          case (?_) {}; // already migrated
          case (null) {
            var counter = 0;
            let entries = List.empty<ContributionEntry>();
            for ((nodeId, contrib) in nodeContribMap.entries()) {
              let nodeName = getNodeName(nodeId);
              for ((payer, cost) in contrib.payers.values()) {
                let cid = "m-" # debug_show(counter);
                counter += 1;
                entries.add({
                  id = cid;
                  nodeId;
                  payer;
                  buzzAmount = cost;
                  description = "Contributed " # debug_show(cost) # " Buzz to '" # nodeName # "'";
                });
              };
            };
            graphContributionList.add(graphId, entries.toArray());
          };
        };
      };
    };
  };

  public shared (msg) func savePublishedGraph(publishedGraphId : Text, selectedContributionIds : [NodeId]) : async SaveResult {
    Debug.print("[savePublishedGraph] publishedGraphId = " # publishedGraphId);
    Debug.print("[savePublishedGraph] selectedContributionIds count = " # debug_show (selectedContributionIds.size()));
    switch (publishedSourceGraphs.get(publishedGraphId)) {
      case (null) { return #err("Graph not found") };
      case (?_) {};
    };
    if (msg.caller.isAnonymous()) { return #err("Must be authenticated") };

    // Lazy migrate old contributions if needed
    migrateGraphContributions(publishedGraphId);

    // Get contribution registry for this graph
    let entries = switch (graphContributionList.get(publishedGraphId)) {
      case (null) { return #err("No contributions found for graph") };
      case (?e) { e };
    };

    // Filter to selected contributions, and only extension contributions earn Trust.
    let selectedSet = Set.empty<NodeId>();
    for (cid in selectedContributionIds.values()) { selectedSet.add(cid) };
    let filtered = List.empty<ContributionEntry>();
    for (e in entries.values()) {
      if (selectedSet.contains(e.id) and contributionExtensionIndex(e.id) != null) { filtered.add(e) };
    };

    // Get already-credited contribution IDs for this caller
    let creditedSet = switch (userContributionCredits.get(publishedGraphId)) {
      case (null) { Set.empty<Text>() };
      case (?userMap) {
        switch (userMap.get(msg.caller)) {
          case (null) { Set.empty<Text>() };
          case (?s) { s.clone() };
        };
      };
    };

    // Separate: new (not credited, payer != caller) vs self-filtered
    let newEntries = List.empty<ContributionEntry>();
    var hasSelfFiltered = false;
    for (e in filtered.values()) {
      if (not creditedSet.contains(e.id)) {
        if (Principal.equal(e.payer, msg.caller)) {
          hasSelfFiltered := true;
        } else {
          newEntries.add(e);
        };
      };
    };

    // If nothing new to credit, return noNewTrust or selfAuthor
    if (newEntries.size() == 0) {
      if (hasSelfFiltered) {
        return #selfAuthor({ message = "Can't save. You're the author." });
      } else {
        if (filtered.size() == 0) {
          return #noNewTrust({ reason = "Core imports don't earn Trust; save an extension to credit its creator." });
        };
        return #noNewTrust({ reason = "No new Trust generated" });
      };
    };

    // Group new contributions by payer, collecting contribution IDs and descriptions
    let payerMap = Map.empty<Principal, { buzzTotal : Int; contribIds : [Text]; descriptions : [Text] }>();
    for (e in newEntries.values()) {
      switch (payerMap.get(e.payer)) {
        case (null) {
          payerMap.add(e.payer, { buzzTotal = e.buzzAmount; contribIds = [e.id]; descriptions = [e.description] });
        };
        case (?existing) {
          let newBuzz = existing.buzzTotal + e.buzzAmount;
          let newIds = Array.tabulate(existing.contribIds.size() + 1, func (i) {
            if (i < existing.contribIds.size()) { existing.contribIds[i] } else { e.id }
          });
          let newDescs = Array.tabulate(existing.descriptions.size() + 1, func (i) {
            if (i < existing.descriptions.size()) { existing.descriptions[i] } else { e.description }
          });
          payerMap.add(e.payer, { buzzTotal = newBuzz; contribIds = newIds; descriptions = newDescs });
        };
      };
    };

    // Compute trust per contribution and credit
    let creditedResults = List.empty<CreditedContribution>();
    for ((payer, bucket) in payerMap.entries()) {
      var totalEarned : Int = 0;
      var allContribIds : [Text] = [];
      var payerDescs : [Text] = [];
      let payerCredited = List.empty<CreditedContribution>();
      var i = 0;
      while (i < bucket.contribIds.size()) {
        let cid = bucket.contribIds[i];
        let desc = bucket.descriptions[i];
        // Look up or initialize saver list for this contribution
        let saverMap = switch (contributionSavers.get(publishedGraphId)) {
          case (null) { Map.empty<Text, List.List<Principal>>() };
          case (?m) { m };
        };
        let saverList = switch (saverMap.get(cid)) {
          case (null) { List.empty<Principal>() };
          case (?l) { l };
        };
        let saveCount = saverList.size() + 1;
        saverList.add(msg.caller);
        saverMap.add(cid, saverList);
        contributionSavers.add(publishedGraphId, saverMap);

        // Find buzz amount for this specific contribution
        var buzzAmount : Int = 0;
        for (e in newEntries.values()) {
          if (e.id == cid) { buzzAmount := e.buzzAmount };
        };
        let earned : Int = (Float.sqrt(saveCount.toFloat()) * ((buzzAmount * TRUST_DECIMALS) / BUZZ_DECIMALS).toFloat()).toInt();
        totalEarned += earned;
        allContribIds := Array.tabulate(allContribIds.size() + 1, func (j) {
          if (j < allContribIds.size()) { allContribIds[j] } else { cid }
        });
        payerDescs := Array.tabulate(payerDescs.size() + 1, func (j) {
          if (j < payerDescs.size()) { payerDescs[j] } else { desc }
        });
        creditedResults.add({ contributionId = cid; description = desc; payer; buzzAmount; earned; saveCount });
        payerCredited.add({ contributionId = cid; description = desc; payer; buzzAmount; earned; saveCount });
        i += 1;
      };
      updateTrustScore(payer, totalEarned);
      let trustTx : TrustTransaction = {
        saver = msg.caller;
        savedAt = Time.now();
        saveNumber = 0; // legacy field kept for backward compat, use contribution-level saveCount
        totalBuzzCost = bucket.buzzTotal;
        earned = totalEarned;
        contributionIds = allContribIds;
        contributionDetails = payerCredited.toArray();
      };
      let existingTrustTxs = switch (trustTransactions.get(payer)) {
        case (null) { List.empty<TrustTransaction>() };
        case (?list) { list };
      };
      existingTrustTxs.add(trustTx);
      trustTransactions.add(payer, existingTrustTxs);
    };

    // Mark all new contribution IDs as credited for this user
    let updatedCredited = creditedSet;
    for (e in newEntries.values()) {
      updatedCredited.add(e.id);
    };
    let userMap = switch (userContributionCredits.get(publishedGraphId)) {
      case (null) { Map.empty<Principal, Set.Set<Text>>() };
      case (?m) { m };
    };
    userMap.add(msg.caller, updatedCredited);
    userContributionCredits.add(publishedGraphId, userMap);

    #ok({ contributions = creditedResults.toArray() })
  };

  public query ({ caller }) func hasUserSavedGraph(publishedGraphId : Text) : async Bool {
    switch (userContributionCredits.get(publishedGraphId)) {
      case (null) { false };
      case (?userMap) {
        switch (userMap.get(caller)) {
          case (null) { false };
          case (?s) { s.size() > 0 };
        };
      };
    };
  };

  public query ({ caller }) func getGraphContributions(publishedGraphId : Text) : async [ContributionView] {
    switch (graphContributionList.get(publishedGraphId)) {
      case (null) { [] };
      case (?entries) {
        let creditedSet = switch (userContributionCredits.get(publishedGraphId)) {
          case (null) { Set.empty<Text>() };
          case (?userMap) {
            switch (userMap.get(caller)) {
              case (null) { Set.empty<Text>() };
              case (?s) { s };
            };
          };
        };
        Array.tabulate(entries.size(), func (i : Nat) : ContributionView {
          let e = entries[i];
          let extIdx = contributionExtensionIndex(e.id);
          let isExt = extIdx != null;
          { id = e.id; nodeId = e.nodeId; description = e.description; payer = e.payer; buzzAmount = e.buzzAmount; alreadyCredited = isExt and creditedSet.contains(e.id); isFromExtension = isExt; extensionIndex = extIdx }
        })
      };
    };
  };

  public shared (msg) func ensureContributionsMigrated(publishedGraphId : Text) : async () {
    migrateGraphContributions(publishedGraphId);
  };

  public query ({ caller }) func getMyTrustTransactions() : async [TrustTransaction] {
    switch (trustTransactions.get(caller)) {
      case (null) { [] };
      case (?list) { list.toArray() };
    };
  };

  func updateTrustScore(user : Principal, delta : Int) {
    let balance = switch (trustScores.get(user)) { case (null) { 0 }; case (?b) { b }; };
    trustScores.add(user, balance + delta);
  };

  public shared (msg) func getMyTrustBalance() : async TrustScore {
    switch (trustScores.get(msg.caller)) { case (null) { 0 }; case (?b) { b }; };
  };

  public query func getBuzzLeaderboard(topN : Nat) : async [BuzzLeaderboardEntry] {
    let entries = trustScores.entries().toArray();
    let sorted = entries.sort(func (a : (Principal, TrustScore), b : (Principal, TrustScore)) : Order.Order {
        if (a.1 > b.1) { #less } else if (a.1 < b.1) { #greater } else { #equal };
    });
    let len = if (sorted.size() < topN) { sorted.size() } else { topN };
    Array.tabulate<BuzzLeaderboardEntry>(
        len,
        func (i : Nat) : BuzzLeaderboardEntry {
            let (principal, score) = sorted[i];
            let profileName = switch (userProfiles.get(principal)) {
                case (null) { null };
                case (?profile) { ?profile.name };
            };
            { principal = principal; profileName = profileName; score = score };
        }
    );
  };

  public query ({ caller }) func getMyBuzzBalance() : async BuzzScore {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only users can view their BUZZ balance");
    };
    switch (buzzScores.get(caller)) {
      case (null) { 0 };
      case (?balance) { balance };
    };
  };

  // AUTHENTICATION AND AUTHORIZATION
  public shared ({ caller }) func initializeAccessControl() : async () {
    AccessControl.initialize(accessControlState, caller);

    if (existingAdmins.size() < 2) {
      let callerExists = existingAdmins.find(func(p : Principal) : Bool { Principal.equal(p, caller) });
      if (callerExists == null and AccessControl.isAdmin(accessControlState, caller)) {
        existingAdmins := existingAdmins.concat([caller]);
      };
    };
  };

  // ── Plugin Binding Helpers & Methods ────────────────────────────────────────

  func getEffectiveUser(caller : Principal) : Principal {
    switch (pluginBindings.get(caller)) {
      case (?user) { user };
      case (null) { caller };
    };
  };

  public query ({ caller }) func getMyPrincipal() : async Principal {
    caller;
  };

  public query ({ caller }) func getPendingPluginBindings() : async [Principal] {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only authenticated users can view pending bindings");
    };
    switch (pendingPluginBindings.get(caller)) {
      case (?list) { list.toArray() };
      case (null) { [] };
    };
  };

  public shared ({ caller }) func approvePluginBinding(pluginPubKey : Principal) : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only authenticated users can approve bindings");
    };
    let pending = switch (pendingPluginBindings.get(caller)) {
      case (?list) { list };
      case (null) { Runtime.trap("No pending bindings found") };
    };
    let found = pending.find(func(p : Principal) : Bool { p == pluginPubKey });
    switch (found) {
      case (null) { Runtime.trap("Plugin key not found in pending bindings") };
      case (?_) {};
    };
    // Remove pluginPubKey from the pending list
    let filtered = List.empty<Principal>();
    for (p in pending.values()) {
      if (p != pluginPubKey) { filtered.add(p) };
    };
    pendingPluginBindings.add(caller, filtered);
    // Add to active bindings
    pluginBindings.add(pluginPubKey, caller);
  };

  public shared ({ caller }) func storeNotesData(json : Text) : async () {
    let effectiveUser = getEffectiveUser(caller);
    notesImports.add(effectiveUser, json);
  };

  public query ({ caller }) func getNotesData() : async ?Text {
    notesImports.get(caller);
  };

  // ── xyz Principal Link Helpers ─────────────────────────────────────────────

  func isXyzBackend(p : Principal) : Bool {
    switch (xyzBackendPrincipals.get(p)) {
      case (?true) { true };
      case (_) { false };
    };
  };

  func requireXyzBackend(caller : Principal) {
    if (not isXyzBackend(caller)) {
      Runtime.trap("Unauthorized: caller is not the registered xyz backend");
    };
  };

  func normalizeLinkCode(code : Text) : Text {
    code.replace(#text "-", "").replace(#text " ", "").toLower();
  };

  // Bounded purge of stale codes. Keys are collected first because Map.delete
  // mutates nodes in place and would corrupt an active iterator.
  func purgeLinkCodes(now : Time.Time) {
    let stale = List.empty<Text>();
    let iter = linkCodes.entries();
    var purged : Nat = 0;
    var scanning = true;
    while (scanning) {
      switch (iter.next()) {
        case (null) { scanning := false };
        case (?entry) {
          let (code, linkCode) = entry;
          if (purged >= 200) {
            scanning := false;
          } else if (now - linkCode.createdAt > LINK_CODE_RETENTION) {
            stale.add(code);
            purged += 1;
          };
        };
      };
    };
    for (code in stale.values()) { linkCodes.remove(code) };
  };

  // Only unexpired pending codes count toward the per-user cap.
  func countPendingCodes(owner : Principal, now : Time.Time) : Nat {
    var pending : Nat = 0;
    for ((_, entry) in linkCodes.entries()) {
      if (Principal.equal(entry.owner, owner)) {
        switch (entry.status) {
          case (#pending) {
            if (now <= entry.expiresAt) { pending += 1 };
          };
          case (#used(_)) {};
        };
      };
    };
    pending;
  };

  func unlinkPrincipal(app : Principal) {
    switch (linksByApp.get(app)) {
      case (?link) {
        xyzToApp.remove(link.xyzPrincipal);
        linksByApp.remove(app);
      };
      case (null) {};
    };
  };

  // ── xyz Principal Link Methods ──────────────────────────────────────────────

  public shared ({ caller }) func beginLink() : async { #ok : Text; #err : Text } {
    if (caller.isAnonymous()) { return #err("Not authenticated") };
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err("Not authorized");
    };
    switch (linksByApp.get(caller)) {
      case (?_) { return #err("Already linked. Unlink first.") };
      case (null) {};
    };
    switch (linkOps.get(caller)) {
      case (?true) { return #err("A link request is already in progress") };
      case (_) {};
    };
    linkOps.add(caller, true);

    var result : { #ok : Text; #err : Text } = #err("Could not generate a link code");
    try {
      let now = Time.now();
      purgeLinkCodes(now);
      if (linkCodes.size() > MAX_OUTSTANDING_CODES) {
        result := #err("Too many outstanding codes, try again later");
      } else if (countPendingCodes(caller, now) >= MAX_PENDING_CODES) {
        result := #err("Too many pending codes");
      } else {
        let code = blobToHex(await Random.blob(), 0, 8);
        linkCodes.add(code, {
          owner = caller;
          createdAt = now;
          expiresAt = now + LINK_CODE_TTL;
          status = #pending;
        });
        result := #ok(code);
      };
    } catch (_e) {
      result := #err("Could not generate a link code");
    } finally {
      linkOps.remove(caller);
    };
    result;
  };

  // Queried by the xyz backend to render a confirmation card before binding.
  // Never consumes the code and never traps. Null covers unknown, expired and
  // already-used codes; the caller reconciles via getLinkForXyz.
  public query ({ caller }) func resolveLinkCode(code : Text) : async ?{
    appPrincipal : Principal;
    displayName : ?Text;
    expiresAt : Time.Time;
  } {
    if (not isXyzBackend(caller)) { return null };
    let normalized = normalizeLinkCode(code);
    let now = Time.now();
    switch (linkCodes.get(normalized)) {
      case (null) { null };
      case (?entry) {
        switch (entry.status) {
          case (#pending) {
            if (now > entry.expiresAt) { return null };
            let displayName = switch (userProfiles.get(entry.owner)) {
              case (?profile) { ?profile.name };
              case (null) { null };
            };
            ?{ appPrincipal = entry.owner; displayName; expiresAt = entry.expiresAt };
          };
          case (#used(_)) { null };
        };
      };
    };
  };

  // Called only by the allowlisted xyz backend. No await: atomic and reentrancy
  // free. Binds P_hv <-> P_xyz and invalidates the owner's other pending codes.
  public shared ({ caller }) func confirmLink(
    code : Text,
    xyzPrincipal : Principal,
  ) : async { #ok : Principal; #err : Text } {
    requireXyzBackend(caller);
    if (xyzPrincipal.isAnonymous()) { return #err("Invalid xyz principal") };

    let normalized = normalizeLinkCode(code);
    let now = Time.now();
    let entry = switch (linkCodes.get(normalized)) {
      case (?e) { e };
      case (null) { return #err("Invalid or expired code") };
    };

    // Idempotent retry: the xyz backend may resend after a SYS_UNKNOWN reply.
    switch (entry.status) {
      case (#used(p)) {
        if (Principal.equal(p, xyzPrincipal)) {
          switch (linksByApp.get(entry.owner)) {
            case (?link) {
              if (Principal.equal(link.xyzPrincipal, xyzPrincipal)) {
                return #ok(entry.owner);
              };
            };
            case (null) {};
          };
        };
        return #err("Invalid or expired code");
      };
      case (#pending) {};
    };

    if (now > entry.expiresAt) { return #err("Invalid or expired code") };

    // One xyz account per app account; the only way to relink is to unlink.
    switch (linksByApp.get(entry.owner)) {
      case (?_) { return #err("This app account is already linked") };
      case (null) {};
    };
    switch (xyzToApp.get(xyzPrincipal)) {
      case (?existing) {
        if (not Principal.equal(existing, entry.owner)) {
          return #err("This xyz account is already linked");
        };
      };
      case (null) {};
    };

    linksByApp.add(entry.owner, {
      appPrincipal = entry.owner;
      xyzPrincipal;
      linkedAt = now;
    });
    xyzToApp.add(xyzPrincipal, entry.owner);
    linkCodes.add(normalized, { entry with status = #used(xyzPrincipal) });

    // Other codes minted by this owner must not be able to relink later.
    let stale = List.empty<Text>();
    for ((otherCode, otherEntry) in linkCodes.entries()) {
      if (Principal.equal(otherEntry.owner, entry.owner) and otherCode != normalized) {
        switch (otherEntry.status) {
          case (#pending) { stale.add(otherCode) };
          case (#used(_)) {};
        };
      };
    };
    for (otherCode in stale.values()) { linkCodes.remove(otherCode) };

    #ok(entry.owner);
  };

  // The app user revokes their own link. Not allowlisted: unlink must work even
  // when xyz is unreachable.
  public shared ({ caller }) func revokeLink() : async { #ok; #err : Text } {
    if (caller.isAnonymous()) { return #err("Not authenticated") };
    switch (linksByApp.get(caller)) {
      case (null) { #err("Not linked") };
      case (?_) { unlinkPrincipal(caller); #ok };
    };
  };

  // The xyz backend revokes on behalf of its own user.
  public shared ({ caller }) func revokeLinkAsXyz(xyzPrincipal : Principal) : async { #ok; #err : Text } {
    requireXyzBackend(caller);
    switch (xyzToApp.get(xyzPrincipal)) {
      case (null) { #err("Not linked") };
      case (?app) { unlinkPrincipal(app); #ok };
    };
  };

  public query ({ caller }) func getMyLink() : async ?{
    xyzPrincipal : Principal;
    linkedAt : Time.Time;
  } {
    switch (linksByApp.get(caller)) {
      case (null) { null };
      case (?link) { ?{ xyzPrincipal = link.xyzPrincipal; linkedAt = link.linkedAt } };
    };
  };

  // Reconciliation read for the xyz backend. Queries must not trap.
  public query ({ caller }) func getLinkForXyz(xyzPrincipal : Principal) : async ?Principal {
    if (not isXyzBackend(caller)) { return null };
    xyzToApp.get(xyzPrincipal);
  };

  // Reverse reconciliation: app principal -> its linked xyz principal. Lets the
  // xyz backend repair a lost reverse index from authority.
  public query ({ caller }) func getLinkedXyzPrincipal(appPrincipal : Principal) : async ?Principal {
    if (not isXyzBackend(caller)) { return null };
    switch (linksByApp.get(appPrincipal)) {
      case (?link) { ?link.xyzPrincipal };
      case (null) { null };
    };
  };

  // Boolean form for UI. Same authority, same allowlist rule.
  public query ({ caller }) func isAppPrincipalLinked(appPrincipal : Principal) : async Bool {
    if (not isXyzBackend(caller)) { return false };
    switch (linksByApp.get(appPrincipal)) {
      case (?_) { true };
      case (null) { false };
    };
  };

  // Admin-only: operability read so the allowlist seed can be verified.
  public query ({ caller }) func getXyzBackendPrincipals() : async [Principal] {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: admin only");
    };
    let out = List.empty<Principal>();
    for ((p, enabled) in xyzBackendPrincipals.entries()) {
      if (enabled) { out.add(p) };
    };
    out.toArray();
  };

  // Admin-only: change the allowlisted xyz backend canister principal.
  public shared ({ caller }) func setXyzBackendPrincipal(p : Principal, enabled : Bool) : async () {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: admin only");
    };
    if (p.isAnonymous()) { Runtime.trap("Invalid principal") };
    if (enabled) { xyzBackendPrincipals.add(p, true) } else { xyzBackendPrincipals.remove(p) };
  };

  // ── xyz Write Channel Helpers ───────────────────────────────────────────────

  func formatBuzz(units : Int) : Text {
    let whole = units / 10;
    let frac = Int.abs(units % 10);
    whole.toText() # "." # frac.toText();
  };

  func buzzBalanceOf(p : Principal) : Int {
    switch (buzzScores.get(p)) {
      case (?b) { b };
      case (null) { 0 };
    };
  };

  func xyzWriteKey(xyz : Principal, writeId : Text) : Text {
    xyz.toText() # "#" # writeId;
  };

  func xyzDisplayName(p : Principal) : ?Text {
    switch (userProfiles.get(p)) {
      case (?profile) { ?profile.name };
      case (null) { null };
    };
  };

  func xyzNameOrPrincipal(p : Principal) : Text {
    switch (xyzDisplayName(p)) {
      case (?name) { name };
      case (null) { p.toText() };
    };
  };

  func xyzRevisionOf(publishedId : Text) : Nat {
    switch (publishedGraphRevisions.get(publishedId)) {
      case (?revision) { revision };
      case (null) { 0 };
    };
  };

  func xyzIsValidName(name : Text, max : Nat) : Bool {
    let trimmed = name.trim(#char ' ');
    trimmed.size() > 0 and trimmed.size() <= max and not trimmed.contains(#text "@");
  };

  func xyzJoin(parts : [Text], sep : Text) : Text {
    var out = "";
    var i = 0;
    for (p in parts.values()) {
      if (i > 0) { out #= sep };
      out #= p;
      i += 1;
    };
    out;
  };

  func xyzTypeLabel(t : Text) : Text {
    switch (t) {
      case ("curation") { "curation" };
      case ("swarm") { "swarm" };
      case ("location") { "location" };
      case ("lawEntity") { "law token" };
      case ("interpEntity") { "interpretation" };
      case (_) { t };
    };
  };

  func xyzNodeTypeOf(id : NodeId) : ?Text {
    if (curationMap.containsKey(id)) { return ?"curation" };
    if (swarmMap.containsKey(id)) { return ?"swarm" };
    if (locationMap.containsKey(id)) { return ?"location" };
    if (lawTokenMap.containsKey(id)) { return ?"lawEntity" };
    if (interpretationTokenMap.containsKey(id)) { return ?"interpEntity" };
    null;
  };

  func xyzNameOf(id : NodeId, nodeType : Text) : ?Text {
    switch (nodeType) {
      case ("curation") { switch (curationMap.get(id)) { case (?c) { ?c.name }; case (null) { null } } };
      case ("swarm") { switch (swarmMap.get(id)) { case (?s) { ?s.name }; case (null) { null } } };
      case ("location") { switch (locationMap.get(id)) { case (?l) { ?l.title }; case (null) { null } } };
      case ("lawEntity") { switch (lawTokenMap.get(id)) { case (?lt) { ?lt.tokenLabel }; case (null) { null } } };
      case ("interpEntity") { switch (interpretationTokenMap.get(id)) { case (?it) { ?it.title }; case (null) { null } } };
      case (_) { null };
    };
  };

  func xyzCreatorOf(id : NodeId, nodeType : Text) : ?Principal {
    switch (nodeType) {
      case ("curation") { switch (curationMap.get(id)) { case (?c) { ?c.creator }; case (null) { null } } };
      case ("swarm") { switch (swarmMap.get(id)) { case (?s) { ?s.creator }; case (null) { null } } };
      case ("location") { switch (locationMap.get(id)) { case (?l) { ?l.creator }; case (null) { null } } };
      case ("lawEntity") { switch (lawTokenMap.get(id)) { case (?lt) { ?lt.creator }; case (null) { null } } };
      case ("interpEntity") { switch (interpretationTokenMap.get(id)) { case (?it) { ?it.creator }; case (null) { null } } };
      case (_) { null };
    };
  };

  func xyzParentIdOf(id : NodeId, nodeType : Text) : ?NodeId {
    switch (nodeType) {
      case ("swarm") { switch (swarmMap.get(id)) { case (?s) { ?s.parentCurationId }; case (null) { null } } };
      case ("location") { switch (locationMap.get(id)) { case (?l) { ?l.parentSwarmId }; case (null) { null } } };
      case ("lawEntity") { switch (lawTokenMap.get(id)) { case (?lt) { ?lt.parentLocationId }; case (null) { null } } };
      case ("interpEntity") { switch (interpretationTokenMap.get(id)) { case (?it) { ?it.parentLawTokenId }; case (null) { null } } };
      case (_) { null };
    };
  };

  func xyzRootCurationOf(id : NodeId) : ?NodeId {
    var current : ?NodeId = ?id;
    var guard = 0;
    while (current != null and guard < 8) {
      guard += 1;
      let cid = switch (current) { case (?x) { x }; case (null) { return null } };
      if (curationMap.containsKey(cid)) { return ?cid };
      let t = switch (xyzNodeTypeOf(cid)) { case (?x) { x }; case (null) { return null } };
      current := xyzParentIdOf(cid, t);
    };
    null;
  };

  func xyzPathNamesOf(id : NodeId, nodeType : Text) : [Text] {
    let leafFirst = List.empty<Text>();
    var currentId : ?NodeId = ?id;
    var currentType : ?Text = ?nodeType;
    var guard = 0;
    while (currentId != null and guard < 8) {
      guard += 1;
      let cid = switch (currentId) { case (?x) { x }; case (null) { "" } };
      let ctype = switch (currentType) { case (?x) { x }; case (null) { "" } };
      switch (xyzNameOf(cid, ctype)) {
        case (?name) { leafFirst.add(name) };
        case (null) {};
      };
      let parent = xyzParentIdOf(cid, ctype);
      currentId := parent;
      currentType := switch (parent) {
        case (?pid) { xyzNodeTypeOf(pid) };
        case (null) { null };
      };
    };
    let arr = leafFirst.toArray();
    Array.tabulate<Text>(arr.size(), func(i : Nat) : Text { arr[arr.size() - 1 - i] });
  };

  func xyzKeccakHex(text : Text) : Text {
    let k = Sha3.Keccak(256);
    k.update(text.encodeUtf8().toArray());
    blobToHex(Blob.fromArray(k.finalize()), 0, 32);
  };

  func xyzPushOrigin(publishedId : Text, entry : XyzOriginEntry) {
    let existing = switch (xyzWriteOrigins.get(publishedId)) {
      case (?list) { list };
      case (null) { [] };
    };
    let appended = existing.concat([entry]);
    let bounded = if (appended.size() > MAX_XYZ_ORIGINS) {
      Array.tabulate(MAX_XYZ_ORIGINS, func(i : Nat) : XyzOriginEntry {
        appended[i + (appended.size() - MAX_XYZ_ORIGINS)]
      })
    } else { appended };
    xyzWriteOrigins.add(publishedId, bounded);
  };

  func xyzExpectedParent(childType : Text) : ?Text {
    switch (childType) {
      case ("swarm") { ?"curation" };
      case ("location") { ?"swarm" };
      case ("lawEntity") { ?"location" };
      case ("interpEntity") { ?"lawEntity" };
      case (_) { null };
    };
  };

  func xyzCurationNameExists(name : Text) : Bool {
    for ((_, c) in curationMap.entries()) {
      if (c.name == name) { return true };
    };
    false;
  };

  func xyzSiblingExists(nodeType : Text, parentId : NodeId, name : Text) : Bool {
    switch (nodeType) {
      case ("swarm") {
        for ((_, s) in swarmMap.entries()) {
          if (s.parentCurationId == parentId and s.name == name) { return true };
        };
        false;
      };
      case ("location") {
        for ((_, l) in locationMap.entries()) {
          if (l.parentSwarmId == parentId and l.title == name) { return true };
        };
        false;
      };
      case ("lawEntity") {
        for ((_, lt) in lawTokenMap.entries()) {
          if (lt.parentLocationId == parentId and lt.tokenLabel == name) { return true };
        };
        false;
      };
      case (_) { false };
    };
  };

  func xyzResolveRef(
    r : XyzRef,
    ancestorsByRef : Map.Map<Text, XyzPathNode>,
  ) : { #ok : XyzSeed; #err : Text } {
    switch (r.nodeType) {
      case (null) {
        switch (ancestorsByRef.get(r.ref)) {
          case (?node) {
            #ok({
              existingId = null;
              nodeType = node.nodeType;
              name = node.name;
              parentId = null;
              newRef = ?node.ref;
              parentRef = node.parentRef;
              tags = node.tags;
              attributes = node.attributes;
              sources = node.sources;
            });
          };
          case (null) { #err("Unknown ancestor ref: " # r.ref) };
        };
      };
      case (?t) {
        switch (xyzNodeTypeOf(r.ref)) {
          case (null) { #err("Node does not exist: " # r.ref) };
          case (?actual) {
            if (actual != t) {
              #err("Node " # r.ref # " is a " # actual # ", not a " # t)
            } else {
              let name = switch (xyzNameOf(r.ref, t)) { case (?n) { n }; case (null) { r.ref } };
              #ok({
                existingId = ?r.ref;
                nodeType = t;
                name;
                parentId = xyzParentIdOf(r.ref, t);
                newRef = null;
                parentRef = null;
                tags = [];
                attributes = [];
                sources = [];
              });
            };
          };
        };
      };
    };
  };

  // ── xyz Write Channel Planner ───────────────────────────────────────────────

  func planXyzWrite(
    writerApp : Principal,
    writeId : Text,
    input : XyzPostInput,
  ) : XyzPlanAttempt {
    if (input.apiVersion != 1) { return #malformed("Unsupported apiVersion") };
    if (not xyzIsValidName(input.title, MAX_XYZ_TITLE)) {
      return #malformed("A graph post needs a title (1-200 chars, no '@').");
    };
    if (input.content.size() == 0) { return #malformed("A graph post needs its content.") };
    if (input.content.size() > MAX_XYZ_CONTENT) { return #malformed("Post content is too large.") };
    if (input.ancestors.size() > MAX_XYZ_ANCESTORS) { return #malformed("Too many new ancestors.") };
    if (input.citations.size() > MAX_XYZ_CITATIONS) { return #malformed("Too many citations.") };

    let ancestorsByRef = Map.empty<Text, XyzPathNode>();
    for (node in input.ancestors.values()) {
      if (node.ref.size() == 0) {
        return #malformed("An ancestor ref cannot be empty.");
      };
      if (node.ref.size() > MAX_XYZ_NAME) {
        return #malformed("The ancestor ref \"" # node.ref # "\" is too long.");
      };
      if (node.ref == "interp") {
        return #malformed("The ref \"interp\" is reserved for the interpretation token.");
      };
      if (ancestorsByRef.containsKey(node.ref)) {
        return #malformed("Duplicate ancestor ref: " # node.ref);
      };
      if (not xyzIsValidName(node.name, MAX_XYZ_NAME)) {
        return #malformed("Invalid name for " # node.ref);
      };
      if (node.nodeType != "curation" and node.nodeType != "swarm" and node.nodeType != "location" and node.nodeType != "lawEntity") {
        return #malformed("Invalid ancestor type: " # node.nodeType);
      };
      if (node.nodeType != "swarm" and node.tags.size() > 0) {
        return #malformed("Tags are only allowed on swarms.");
      };
      if (node.nodeType == "curation" and node.parentRef != null) {
        return #malformed("A new curation cannot have a parent.");
      };
      if (node.nodeType != "curation" and node.parentRef == null) {
        return #malformed("A new " # node.nodeType # " needs a parentRef.");
      };
      ancestorsByRef.add(node.ref, node);
    };

    let parentLawSeed = switch (xyzResolveRef(input.parentLaw, ancestorsByRef)) {
      case (#err(m)) { return #malformed(m) };
      case (#ok(s)) { s };
    };
    if (parentLawSeed.nodeType != "lawEntity") {
      return #malformed("The post must attach to a law token, not a " # parentLawSeed.nodeType);
    };

    let chainLeafFirst = List.empty<XyzSeed>();
    let seen = Set.empty<Text>();
    chainLeafFirst.add(parentLawSeed);
    switch (parentLawSeed.existingId) {
      case (?id) { seen.add("id:" # id) };
      case (null) {
        switch (parentLawSeed.newRef) {
          case (?r) { seen.add("ref:" # r) };
          case (null) {};
        };
      };
    };
    var current = parentLawSeed;
    var stopped = false;
    var guard = 0;
    while (not stopped and guard < 8) {
      guard += 1;
      switch (current.existingId) {
        case (?id) {
          if (current.nodeType == "curation") {
            stopped := true;
          } else {
            let expected = switch (xyzExpectedParent(current.nodeType)) {
              case (?t) { t };
              case (null) { return #malformed("Invalid node type in path") };
            };
            let parent = switch (xyzParentIdOf(id, current.nodeType)) {
              case (null) { return #malformed("The path stops before a curation.") };
              case (?p) { p };
            };
            let pt = switch (xyzNodeTypeOf(parent)) {
              case (null) { return #malformed("A path parent is missing.") };
              case (?t) { t };
            };
            if (pt != expected) {
              return #malformed("Invalid hierarchy: " # current.nodeType # " under " # pt);
            };
            let key = "id:" # parent;
            if (seen.contains(key)) { return #malformed("The path contains a cycle.") };
            seen.add(key);
            let name = switch (xyzNameOf(parent, pt)) {
              case (?n) { n };
              case (null) { parent };
            };
            current := {
              existingId = ?parent;
              nodeType = pt;
              name;
              parentId = xyzParentIdOf(parent, pt);
              newRef = null;
              parentRef = null;
              tags = [];
              attributes = [];
              sources = [];
            };
            chainLeafFirst.add(current);
          };
        };
        case (null) {
          switch (current.parentRef) {
            case (null) {
              if (current.nodeType == "curation") {
                stopped := true;
              } else {
                return #malformed("The path stops before a curation.");
              };
            };
            case (?pr) {
              let next = switch (xyzResolveRef(pr, ancestorsByRef)) {
                case (#err(m)) { return #malformed(m) };
                case (#ok(s)) { s };
              };
              let expected = switch (xyzExpectedParent(current.nodeType)) {
                case (?t) { t };
                case (null) { return #malformed("Invalid node type in path") };
              };
              if (next.nodeType != expected) {
                return #malformed("Invalid hierarchy: " # current.nodeType # " under " # next.nodeType);
              };
              let key = switch (next.newRef) {
                case (?r) { "ref:" # r };
                case (null) {
                  switch (next.existingId) {
                    case (?id) { "id:" # id };
                    case (null) { "none" };
                  };
                };
              };
              if (seen.contains(key)) { return #malformed("The path contains a cycle.") };
              seen.add(key);
              current := next;
              chainLeafFirst.add(next);
            };
          };
        };
      };
    };
    if (not stopped) { return #malformed("The path is too deep or cyclic.") };

    let leafArr = chainLeafFirst.toArray();
    let chain = Array.tabulate(leafArr.size(), func(i : Nat) : XyzSeed {
      leafArr[leafArr.size() - 1 - i]
    });
    let root = chain[0];
    if (root.nodeType != "curation") {
      return #malformed("The path does not reach a curation.");
    };

    let chainRefs = Set.empty<Text>();
    for (seg in chain.values()) {
      switch (seg.newRef) {
        case (?r) { chainRefs.add(r) };
        case (null) {};
      };
    };
    for ((ref, _) in ancestorsByRef.entries()) {
      if (not chainRefs.contains(ref)) {
        return #malformed("Only nodes on the path to the interpretation token may be created.");
      };
    };

    let conflicts = List.empty<XyzConflict>();
    var blockedReason : ?Text = null;
    func addBlock(kind : Text, line : Text) {
      conflicts.add({ severity = #block; kind; line });
      if (blockedReason == null) { blockedReason := ?line };
    };

    // Assign ids and paths, root first. Existing nodes keep their ids.
    let ids = List.empty<NodeId>();
    let paths = List.empty<[Text]>();
    let namesSoFar = List.empty<Text>();
    let resolvedNew = List.empty<XyzResolvedNode>();
    var parentId : ?NodeId = null;
    var newCurations : Nat = 0;
    for (seg in chain.values()) {
      namesSoFar.add(seg.name);
      let names = namesSoFar.toArray();
      let nodeId = switch (seg.existingId) {
        case (?id) { id };
        case (null) {
          if (seg.nodeType == "curation") {
            newCurations += 1;
            let base = generateId("curation", seg.name, writerApp);
            let candidate = if (xyzNodeTypeOf(base) == null) { base } else { base # "-" # writeId };
            if (xyzNodeTypeOf(candidate) != null) {
              addBlock("ambiguousId", "Could not allocate an id for \"" # seg.name # "\".");
            };
            candidate;
          } else {
            let candidate = xyzJoin(names, "@");
            if (xyzNodeTypeOf(candidate) != null) {
              addBlock("ambiguousId", "The id \"" # candidate # "\" is already used.");
            };
            candidate;
          };
        };
      };
      switch (seg.existingId) {
        case (null) {
          let parentForCheck = switch (parentId) { case (?p) { p }; case (null) { "" } };
          if (seg.nodeType == "curation") {
            if (xyzCurationNameExists(seg.name)) {
              addBlock("duplicate", "A curation named \"" # seg.name # "\" already exists.");
            };
          } else if (xyzSiblingExists(seg.nodeType, parentForCheck, seg.name)) {
            addBlock("duplicate", "A " # xyzTypeLabel(seg.nodeType) # " named \"" # seg.name # "\" already exists under this parent.");
          };
          let nodeCost = switch (seg.nodeType) {
            case ("curation") { 10 };
            case ("swarm") { 20 };
            case ("location") { 30 };
            case ("lawEntity") { 40 };
            case (_) { 0 };
          };
          resolvedNew.add({
            ref = switch (seg.newRef) { case (?r) { r }; case (null) { "" } };
            nodeType = seg.nodeType;
            name = seg.name;
            nodeId;
            parentId;
            path = names;
            tags = seg.tags;
            attributes = seg.attributes;
            sources = seg.sources;
            cost = nodeCost;
          });
        };
        case (?_) {};
      };
      ids.add(nodeId);
      paths.add(names);
      parentId := ?nodeId;
    };
    let idArr = ids.toArray();
    let pathArr = paths.toArray();
    let parentLawId = parentId;

    // Interp token id, unique by principal + timestamp.
    let interpBase = generateId("interpretationToken", input.title, writerApp);
    let interpId = if (xyzNodeTypeOf(interpBase) == null) { interpBase } else { interpBase # "-" # writeId };
    if (xyzNodeTypeOf(interpId) != null) {
      addBlock("ambiguousId", "Could not allocate an id for the interpretation token.");
    };
    let interpPath = namesSoFar.toArray().concat([input.title]);
    let interpResolved : XyzResolvedNode = {
      ref = "interp";
      nodeType = "interpEntity";
      name = input.title;
      nodeId = interpId;
      parentId = parentLawId;
      path = interpPath;
      tags = [];
      attributes = [];
      sources = [];
      cost = 50;
    };

    // Permission: every existing creator on the path.
    let creatorMap = Map.empty<Principal, XyzPathCreator>();
    for (seg in chain.values()) {
      switch (seg.existingId) {
        case (?id) {
          switch (xyzCreatorOf(id, seg.nodeType)) {
            case (?creator) {
              if (not Principal.equal(creator, writerApp)) {
                creatorMap.add(creator, {
                  appPrincipal = creator;
                  displayName = xyzDisplayName(creator);
                  linked = linksByApp.containsKey(creator);
                });
              };
            };
            case (null) {};
          };
        };
        case (null) {};
      };
    };
    // Preview information only: who created the existing nodes on this path.
    // Never a blocker. Social policy (mutuals, vouching, governance) lives in xyz;
    // this backend enforces structure only.
    let pathCreators = creatorMap.values().toArray();

    // Citations: this interp -> existing nodes.
    let citationResolved = List.empty<{ targetId : NodeId; edgeLabel : Text; bidirectional : Bool }>();
    let citationPlans = List.empty<XyzEdgePlan>();
    let seenTargets = Set.empty<NodeId>();
    for (cit in input.citations.values()) {
      let t = switch (cit.target.nodeType) {
        case (null) { return #malformed("A citation target needs its nodeType.") };
        case (?t) { t };
      };
      let targetType = switch (xyzNodeTypeOf(cit.target.ref)) {
        case (null) { addBlock("missingTarget", "The cited node does not exist: " # cit.target.ref); "" };
        case (?actual) { actual };
      };
      if (targetType != "") {
        if (targetType != t) {
          addBlock("targetTypeMismatch", "The cited node is a " # targetType # ", not a " # t # ".");
        } else if (cit.edgeLabel.size() == 0 or cit.edgeLabel.size() > 100) {
          return #malformed("A citation needs a label (1-100 chars).");
        } else if (seenTargets.contains(cit.target.ref)) {
          addBlock("duplicateCitation", "The same node is cited twice.");
        } else {
          var onPath = false;
          for (seg in chain.values()) {
            switch (seg.existingId) {
              case (?id) {
                if (id == cit.target.ref) { onPath := true };
              };
              case (null) {};
            };
          };
          if (onPath) {
            addBlock("hierarchyEdge", "Hierarchy is implied by the parent; remove this citation.");
          } else {
            seenTargets.add(cit.target.ref);
            let targetRoot = xyzRootCurationOf(cit.target.ref);
            let sameRoot = switch (targetRoot) {
              case (?tr) {
                switch (root.existingId) {
                  case (?wr) { tr == wr };
                  case (null) { false };
                };
              };
              case (null) { false };
            };
            if (not sameRoot) {
              let published = switch (targetRoot) {
                case (?tr) { curationToPublishedGraphId.containsKey(tr) };
                case (null) { false };
              };
              if (not published) {
                addBlock("unpublishedTarget", "The cited node belongs to an unpublished graph.");
              } else {
                citationResolved.add({ targetId = cit.target.ref; edgeLabel = cit.edgeLabel; bidirectional = cit.bidirectional });
                let tname = switch (xyzNameOf(cit.target.ref, targetType)) {
                  case (?n) { n };
                  case (null) { cit.target.ref };
                };
                citationPlans.add({
                  targetId = cit.target.ref;
                  targetType;
                  edgeLabel = cit.edgeLabel;
                  bidirectional = cit.bidirectional;
                  cost = 1;
                  line = "This will create a cross-reference \"" # input.title # " → " # tname # "\" labelled \"" # cit.edgeLabel # "\".";
                });
              };
            } else {
              citationResolved.add({ targetId = cit.target.ref; edgeLabel = cit.edgeLabel; bidirectional = cit.bidirectional });
              let tname = switch (xyzNameOf(cit.target.ref, targetType)) {
                case (?n) { n };
                case (null) { cit.target.ref };
              };
              citationPlans.add({
                targetId = cit.target.ref;
                targetType;
                edgeLabel = cit.edgeLabel;
                bidirectional = cit.bidirectional;
                cost = 1;
                line = "This will create a cross-reference \"" # input.title # " → " # tname # "\" labelled \"" # cit.edgeLabel # "\".";
              });
            };
          };
        };
      };
    };

    // Cost, balance, published graph, revision.
    var cost : Int = 50;
    var creates : Nat = 1;
    for (node in resolvedNew.values()) {
      cost += node.cost;
      creates += 1;
    };
    for (_ in citationResolved.values()) { cost += 1 };
    let balance = buzzBalanceOf(writerApp);
    let publishedGraphId = switch (root.existingId) {
      case (?rid) { curationToPublishedGraphId.get(rid) };
      case (null) { null };
    };
    let revision = switch (publishedGraphId) {
      case (?pid) { xyzRevisionOf(pid) + 1 };
      case (null) { 1 };
    };

    // Lines.
    let lines = List.empty<Text>();
    var i = 0;
    for (seg in chain.values()) {
      if (seg.existingId == null) {
        let names = pathArr[i];
        let pathText = xyzJoin(names, " › ");
        let typeLabel = xyzTypeLabel(seg.nodeType);
        if (i == 0) {
          lines.add("This will create an entirely new curation named \"" # seg.name # "\".");
        } else {
          let prev = chain[i - 1];
          let prevPathText = xyzJoin(pathArr[i - 1], " › ");
          if (prev.existingId != null) {
            lines.add(prevPathText # " already exists. This will add a new " # typeLabel # " \"" # seg.name # "\".");
          } else {
            lines.add("Under the new " # xyzTypeLabel(prev.nodeType) # " \"" # prev.name # "\", this will create a " # typeLabel # " \"" # seg.name # "\".");
          };
        };
      };
      i += 1;
    };
    // Interp line.
    let lastIndex = chain.size() - 1;
    let lastSeg = chain[lastIndex];
    let lastPathText = xyzJoin(pathArr[lastIndex], " › ");
    if (lastSeg.existingId != null) {
      lines.add(lastPathText # " already exists. This will add a new interpretation \"" # input.title # "\".");
    } else {
      lines.add("Under the new law token \"" # lastSeg.name # "\", this will create the interpretation \"" # input.title # "\".");
    };
    switch (publishedGraphId) {
      case (?_) {
        lines.add("This will extend the published graph \"" # root.name # "\" (revision " # (revision - 1).toText() # " → " # revision.toText() # ").");
      };
      case (null) {};
    };
    for (edge in citationPlans.values()) { lines.add(edge.line) };
    if (pathCreators.size() > 0) {
      let names = pathCreators.map(func(c : XyzPathCreator) : Text { xyzNameOrPrincipal(c.appPrincipal) });
      lines.add("This path was created by " # xyzJoin(names, ", ") # "; xyz decides whether you may extend it.");
    };

    // Node plans (chain + interp).
    let nodePlans = List.empty<XyzNodePlan>();
    i := 0;
    for (seg in chain.values()) {
      let names = pathArr[i];
      let pathText = xyzJoin(names, " › ");
      let nodeCost = if (seg.existingId == null) {
        switch (seg.nodeType) {
          case ("curation") { 10 };
          case ("swarm") { 20 };
          case ("location") { 30 };
          case ("lawEntity") { 40 };
          case (_) { 0 };
        };
      } else { 0 };
      nodePlans.add({
        ref = switch (seg.newRef) { case (?r) { r }; case (null) { switch (seg.existingId) { case (?id) { id }; case (null) { "" } } } };
        nodeType = seg.nodeType;
        name = seg.name;
        parentId = if (i == 0) { null } else { ?idArr[i - 1] };
        path = names;
        pathText;
        owner = if (i == 0) { null } else {
          switch (xyzNodeTypeOf(idArr[i - 1])) {
            case (?t) { xyzCreatorOf(idArr[i - 1], t) };
            case (null) { null };
          };
        };
        cost = nodeCost;
        line = "";
      });
      i += 1;
    };
    nodePlans.add({
      ref = "interp";
      nodeType = "interpEntity";
      name = input.title;
      parentId = parentLawId;
      path = interpPath;
      pathText = xyzJoin(interpPath, " › ");
      owner = switch (parentLawId) {
        case (?p) { switch (xyzNodeTypeOf(p)) { case (?t) { xyzCreatorOf(p, t) }; case (null) { null } } };
        case (null) { null };
      };
      cost = 50;
      line = "";
    });

    // Conflicts lines.
    let conflictArr = conflicts.toArray();
    for (c in conflictArr.values()) { lines.add(c.line) };

    // Digest: canonical, stable across preview and commit (no generated ids).
    let digestLines = List.empty<Text>();
    digestLines.add("writer|" # writerApp.toText());
    digestLines.add("api|" # input.apiVersion.toText());
    digestLines.add("title|" # input.title);
    digestLines.add("content|" # input.content);
    digestLines.add("root|" # root.name);
    let digestPid = switch (publishedGraphId) { case (?p) { p }; case (null) { "-" } };
    digestLines.add("pid|" # digestPid);
    digestLines.add("revision|" # revision.toText());
    digestLines.add("cost|" # cost.toText());
    for (seg in chain.values()) {
      let existing = switch (seg.existingId) {
        case (?id) { "id:" # id };
        case (null) {
          let refText = switch (seg.newRef) { case (?r) { r }; case (null) { "" } };
          "new:" # refText;
        };
      };
      let attrs = List.empty<Text>();
      for ((k, vs) in seg.attributes.values()) {
        attrs.add(k # "=" # xyzJoin(vs.sort(), ","));
      };
      let srcs = List.empty<Text>();
      for (s in seg.sources.values()) { srcs.add(s.name # "|" # s.url) };
      digestLines.add("seg|" # seg.nodeType # "|" # seg.name # "|" # existing # "|" # xyzJoin(attrs.toArray().sort(), ";") # "|" # xyzJoin(srcs.toArray().sort(), ";") # "|" # xyzJoin(seg.tags.sort(), ","));
    };
    digestLines.add("interp|" # input.title);
    for (edge in citationResolved.values()) {
      let directionFlag = if (edge.bidirectional) { "1" } else { "0" };
      digestLines.add("cit|" # edge.targetId # "|" # edge.edgeLabel # "|" # directionFlag);
    };
    let creatorLines = List.empty<Text>();
    for (c in pathCreators.values()) { creatorLines.add(c.appPrincipal.toText()) };
    for (line in creatorLines.toArray().sort().values()) { digestLines.add("creator|" # line) };
    for (c in conflictArr.values()) {
      let severityText = switch (c.severity) { case (#block) { "block" }; case (#warn) { "warn" } };
      digestLines.add("conflict|" # c.kind # "|" # severityText);
    };
    let digest = xyzKeccakHex(xyzJoin(digestLines.toArray(), "\n"));

    let plan : XyzPlan = {
      rootCuration = root.name;
      publishedGraphId;
      revision;
      creates;
      cost;
      costText = formatBuzz(cost);
      balance;
      balanceText = formatBuzz(balance);
      nodes = nodePlans.toArray();
      edges = citationPlans.toArray();
      conflicts = conflictArr;
      pathCreators;
      lines = lines.toArray();
      digest;
    };
    let resolved : XyzResolved = {
      newNodes = resolvedNew.toArray();
      interp = interpResolved;
      citations = citationResolved.toArray();
      rootCurationId = root.existingId;
      rootCurationName = root.name;
      publishedGraphId;
      revision;
      cost;
    };
    #ok({ plan; resolved; blockedReason });
  };

  // ── xyz Write Channel Applier ───────────────────────────────────────────────

  func applyXyzWrite(
    writerApp : Principal,
    writerXyz : Principal,
    writeId : Text,
    input : XyzPostInput,
    resolved : XyzResolved,
  ) : XyzCommitOk {
    let now = Time.now();

    for (node in resolved.newNodes.values()) {
      switch (node.nodeType) {
        case ("curation") {
          curationMap.add(node.nodeId, {
            id = node.nodeId;
            name = node.name;
            creator = writerApp;
            customAttributes = attributesToWeighted(node.attributes);
            sources = node.sources;
            timestamps = { createdAt = now };
          });
        };
        case ("swarm") {
          swarmMap.add(node.nodeId, {
            id = node.nodeId;
            name = node.name;
            tags = node.tags;
            parentCurationId = switch (node.parentId) { case (?p) { p }; case (null) { "" } };
            creator = writerApp;
            customAttributes = attributesToWeighted(node.attributes);
            sources = node.sources;
            timestamps = { createdAt = now };
            forkSource = null;
            forkPrincipal = null;
          });
        };
        case ("location") {
          locationMap.add(node.nodeId, {
            id = node.nodeId;
            title = node.name;
            customAttributes = attributesToWeighted(node.attributes);
            sources = node.sources;
            parentSwarmId = switch (node.parentId) { case (?p) { p }; case (null) { "" } };
            creator = writerApp;
            timestamps = { createdAt = now };
          });
        };
        case ("lawEntity") {
          lawTokenMap.add(node.nodeId, {
            id = node.nodeId;
            tokenLabel = node.name;
            parentLocationId = switch (node.parentId) { case (?p) { p }; case (null) { "" } };
            creator = writerApp;
            customAttributes = attributesToWeighted(node.attributes);
            sources = node.sources;
            timestamps = { createdAt = now };
          });
        };
        case (_) {};
      };
    };

    let interp = resolved.interp;
    interpretationTokenMap.add(interp.nodeId, {
      id = interp.nodeId;
      title = interp.name;
      contentVersions = [{ content = input.content; contributor = writerApp; timestamp = now }];
      parentLawTokenId = switch (interp.parentId) { case (?p) { p }; case (null) { "" } };
      customAttributes = [];
      sources = [];
      creator = writerApp;
      timestamps = { createdAt = now };
    });

    for (cit in resolved.citations.values()) {
      let edge : SourceGraphEdge = {
        source = interp.nodeId;
        target = cit.targetId;
        weightedLabels = [{ value = cit.edgeLabel; weight = 1 }];
        directionality = if (cit.bidirectional) { #bidirectional } else { #unidirectional };
      };
      let existing = switch (sourceEdges.get(interp.nodeId)) {
        case (?list) { list };
        case (null) { List.empty<SourceGraphEdge>() };
      };
      existing.add(edge);
      sourceEdges.add(interp.nodeId, existing);
    };

    let newCurations = resolved.newNodes.filter(func(n : XyzResolvedNode) : Bool {
      n.nodeType == "curation"
    }).size();
    let hierarchyEdges = resolved.newNodes.size() + 1 - newCurations;
    var attributeCount : Nat = 0;
    var sourcesCount : Nat = 0;
    for (node in resolved.newNodes.values()) {
      attributeCount += countRawAttributes(node.attributes);
      sourcesCount += node.sources.size();
    };
    let totalNodes = resolved.newNodes.size() + 1;

    let pid = switch (resolved.publishedGraphId) {
      case (?existingPid) { existingPid };
      case (null) {
        let base = generatePublishedSourceGraphId(writerApp);
        if (publishedSourceGraphs.containsKey(base)) { base # "-" # writeId } else { base };
      };
    };
    let creatorName = xyzNameOrPrincipal(writerApp);

    var xyzExtensionIndex : ?Nat = null;
    switch (resolved.publishedGraphId) {
      case (?existingPid) {
        switch (publishedSourceGraphs.get(existingPid)) {
          case (?meta) {
            xyzExtensionIndex := ?meta.extensionLog.size();
            let entry : ExtensionEntry = {
              extendedAt = now;
              extendedBy = writerApp;
              extendedByName = creatorName;
              addedNodes = totalNodes;
              addedEdges = resolved.citations.size();
              addedHierarchyEdges = hierarchyEdges;
              addedAttributes = attributeCount;
              addedSources = ?sourcesCount;
              comment = "";
              baseExtensionIndex = null;
            };
            let authors = if (meta.authors.find(func(a : Text) : Bool { a == creatorName }) == null) {
              Array.tabulate(meta.authors.size() + 1, func(i : Nat) : Text {
                if (i < meta.authors.size()) { meta.authors[i] } else { creatorName }
              })
            } else { meta.authors };
            let updated : PublishedSourceGraphMeta = {
              meta with
              nodeCount = meta.nodeCount + totalNodes;
              edgeCount = meta.edgeCount + resolved.citations.size() + hierarchyEdges;
              hierarchyEdgeCount = meta.hierarchyEdgeCount + hierarchyEdges;
              attributeCount = meta.attributeCount + attributeCount;
              sourcesCount = ?(meta.sourcesCount.get(0) + sourcesCount);
              extensionLog = meta.extensionLog.concat([entry]);
              authors;
            };
            publishedSourceGraphs.add(existingPid, updated);
            ignore bumpPublishedGraphRevision(existingPid);
            let metrics = switch (publishedGraphBuzzMetrics.get(existingPid)) {
              case (?m) { m };
              case (null) { { cumulativeBuzzSpent = 0; extensionCount = meta.extensionLog.size() } };
            };
            publishedGraphBuzzMetrics.add(existingPid, {
              cumulativeBuzzSpent = metrics.cumulativeBuzzSpent + resolved.cost;
              extensionCount = metrics.extensionCount + 1;
            });
          };
          case (null) {};
        };
      };
      case (null) {
        let meta : PublishedSourceGraphMeta = {
          id = pid;
          name = resolved.rootCurationName;
          creator = writerApp;
          creatorName;
          publishedAt = now;
          nodeCount = totalNodes;
          edgeCount = resolved.citations.size() + hierarchyEdges;
          hierarchyEdgeCount = hierarchyEdges;
          attributeCount;
          sourcesCount = ?sourcesCount;
          extensionLog = [];
          artworkDataUrl = null;
          terrainParams = null;
          authors = [creatorName];
          comment = "";
        };
        publishedSourceGraphs.add(pid, meta);
        ignore bumpPublishedGraphRevision(pid);
        publishedGraphBuzzMetrics.add(pid, { cumulativeBuzzSpent = resolved.cost; extensionCount = 0 });
      };
    };

    let rootId = switch (resolved.rootCurationId) {
      case (?id) { id };
      case (null) {
        switch (resolved.newNodes.find(func(n : XyzResolvedNode) : Bool { n.nodeType == "curation" })) {
          case (?n) { n.nodeId };
          case (null) { "" };
        };
      };
    };
    if (rootId != "") { curationToPublishedGraphId.add(rootId, pid) };

    let contributions = List.empty<ContributionEntry>();
    var contribIndex = 0;
    let contribPrefix = switch (xyzExtensionIndex) {
      case (?extIdx) { "e" # extIdx.toText() # ":x:" # writeId # ":" };
      case (null) { "x:" # writeId # ":" };
    };
    for (node in resolved.newNodes.values()) {
      contributions.add({
        id = contribPrefix # contribIndex.toText();
        nodeId = node.nodeId;
        payer = writerApp;
        buzzAmount = node.cost;
        description = "Created " # xyzTypeLabel(node.nodeType) # " '" # node.name # "'";
      });
      contribIndex += 1;
    };
    contributions.add({
      id = contribPrefix # contribIndex.toText();
      nodeId = interp.nodeId;
      payer = writerApp;
      buzzAmount = 50;
      description = "Created interpretation '" # interp.name # "'";
    });
    let existingContribs = switch (graphContributionList.get(pid)) {
      case (?list) { list };
      case (null) { [] };
    };
    graphContributionList.add(pid, existingContribs.concat(contributions.toArray()));

    let existingNodeContribs = switch (publishedNodeContributions.get(pid)) {
      case (?m) { m };
      case (null) { Map.empty<NodeId, NodeContribution>() };
    };
    for (node in resolved.newNodes.values()) {
      existingNodeContribs.add(node.nodeId, {
        payers = List.singleton<(Principal, Int)>((writerApp, node.cost));
      });
    };
    existingNodeContribs.add(interp.nodeId, {
      payers = List.singleton<(Principal, Int)>((writerApp, 50));
    });
    publishedNodeContributions.add(pid, existingNodeContribs);

    updateBuzzScore(writerApp, -resolved.cost);
    let txs = switch (buzzTransactions.get(writerApp)) {
      case (?list) { list };
      case (null) { List.empty<BuzzTransaction>() };
    };
    txs.add({ amount = resolved.cost; timestamp = now; publishedGraphId = pid });
    buzzTransactions.add(writerApp, txs);

    xyzPushOrigin(pid, {
      writerApp;
      writerXyz;
      writeId;
      at = now;
      nodes = totalNodes;
      cost = resolved.cost;
    });

    let nodeResults = resolved.newNodes.map(
      func(n : XyzResolvedNode) : { ref : Text; nodeId : NodeId; path : [Text] } {
        { ref = n.ref; nodeId = n.nodeId; path = n.path };
      }
    );

    {
      publishedGraphId = pid;
      revision = xyzRevisionOf(pid);
      cost = resolved.cost;
      costText = formatBuzz(resolved.cost);
      interpNodeId = interp.nodeId;
      path = interp.path;
      nodes = nodeResults.concat([{ ref = "interp"; nodeId = interp.nodeId; path = interp.path }]);
    };
  };

  // ── xyz Write Channel Methods ───────────────────────────────────────────────

  public shared ({ caller }) func previewXyzWrite(
    writerXyz : Principal,
    writeId : Text,
    // deprecated: accepted and ignored; social policy lives in xyz. Removed in a later deploy.
    mutualFollowXyz : [Principal],
    input : XyzPostInput,
  ) : async XyzPreviewResult {
    ignore mutualFollowXyz;
    requireXyzBackend(caller);
    let writerApp = switch (xyzToApp.get(writerXyz)) {
      case (?app) { app };
      case (null) {
        return #notLinked({ writerXyz; message = "This xyz account is not linked to a hyvmind.app account." });
      };
    };
    let now = Time.now();
    switch (lastXyzPreviewAt.get(writerApp)) {
      case (?last) {
        if (now - last < XYZ_PREVIEW_COOLDOWN) {
          let remaining = (XYZ_PREVIEW_COOLDOWN - (now - last)) / 1_000_000;
          return #throttled({ retryAfterMs = Int.abs(remaining).toNat() });
        };
      };
      case (null) {};
    };
    lastXyzPreviewAt.add(writerApp, now);

    let outcome = switch (planXyzWrite(writerApp, writeId, input)) {
      case (#malformed(m)) { return #err({ kind = #malformed; message = m }) };
      case (#ok(o)) { o };
    };
    let plan = outcome.plan;
    switch (outcome.blockedReason) {
      case (?reason) {
        return #blocked({
          message = "Cannot write: " # reason;
          plan;
          pathCreators = plan.pathCreators;
          reason;
        });
      };
      case (null) {};
    };
    if (plan.cost > plan.balance) {
      return #insufficient({
        message = "Insufficient BUZZ. This write costs " # plan.costText # " BUZZ; the linked account has " # plan.balanceText # ".";
        plan;
        topUpPath = XYZ_TOP_UP_PATH;
      });
    };
    #ready({ message = "This will cost you " # plan.costText # " BUZZ. Proceed?"; plan });
  };

  public shared ({ caller }) func commitXyzWrite(
    writerXyz : Principal,
    writeId : Text,
    expectedDigest : Text,
    // deprecated: accepted and ignored; social policy lives in xyz. Removed in a later deploy.
    mutualFollowXyz : [Principal],
    input : XyzPostInput,
  ) : async XyzCommitResult {
    ignore mutualFollowXyz;
    requireXyzBackend(caller);
    let key = xyzWriteKey(writerXyz, writeId);
    switch (xyzWrites.get(key)) {
      case (?record) {
        if (record.digest == expectedDigest) { return #ok(record.result) };
        return #conflict({ message = "This writeId was already used with a different payload." });
      };
      case (null) {};
    };
    let writerApp = switch (xyzToApp.get(writerXyz)) {
      case (?app) { app };
      case (null) {
        return #notLinked({ writerXyz; message = "This xyz account is not linked to a hyvmind.app account." });
      };
    };
    let outcome = switch (planXyzWrite(writerApp, writeId, input)) {
      case (#malformed(m)) { return #err({ kind = #malformed; message = m }) };
      case (#ok(o)) { o };
    };
    let plan = outcome.plan;
    switch (outcome.blockedReason) {
      case (?reason) {
        return #blocked({
          message = "Cannot write: " # reason;
          plan;
          pathCreators = plan.pathCreators;
          reason;
        });
      };
      case (null) {};
    };
    if (plan.cost > plan.balance) {
      return #insufficient({
        message = "Insufficient BUZZ. This write costs " # plan.costText # " BUZZ; the linked account has " # plan.balanceText # ".";
        plan;
        topUpPath = XYZ_TOP_UP_PATH;
      });
    };
    if (plan.digest != expectedDigest) {
      return #stale({ message = "The graph changed; review the updated plan."; plan });
    };
    let result = applyXyzWrite(writerApp, writerXyz, writeId, input, outcome.resolved);
    xyzWrites.add(key, {
      owner = writerApp;
      xyz = writerXyz;
      writeId;
      digest = plan.digest;
      cost = plan.cost;
      result;
      createdAt = Time.now();
    });
    #ok(result);
  };

  public query ({ caller }) func getXyzWrite(
    xyzPrincipal : Principal,
    writeId : Text,
  ) : async ?XyzCommitOk {
    if (not isXyzBackend(caller)) { return null };
    switch (xyzWrites.get(xyzWriteKey(xyzPrincipal, writeId))) {
      case (?record) {
        if (Principal.equal(record.xyz, xyzPrincipal)) { ?record.result } else { null };
      };
      case (null) { null };
    };
  };

  public query ({ caller }) func getXyzBuzzBalance(
    writerXyz : Principal,
  ) : async ?{ units : Int; text : Text } {
    if (not isXyzBackend(caller)) { return null };
    switch (xyzToApp.get(writerXyz)) {
      case (null) { null };
      case (?app) {
        let units = buzzBalanceOf(app);
        ?{ units; text = formatBuzz(units) };
      };
    };
  };

  // ── Vault Push Methods ─────────────────────────────────────────────────────

  /// Called by the web app user (via II) to stage notes for Obsidian vault export.
  public shared ({ caller }) func pushToVault(json : Text) : async () {
    let effectiveUser = getEffectiveUser(caller);
    vaultPushData.add(effectiveUser, json);
  };

  /// Called by the Obsidian plugin to cheaply check if push data is available.
  public query ({ caller }) func hasPendingVaultPush() : async Bool {
    let effectiveUser = getEffectiveUser(caller);
    switch (vaultPushData.get(effectiveUser)) {
      case (?data) { data != "" };
      case (null) { false };
    };
  };

  /// Called by the Obsidian plugin to retrieve and clear pending vault push data.
  /// Atomically reads and removes to prevent re-processing on retry.
  public shared ({ caller }) func getAndClearPendingVaultPush() : async ?Text {
    let effectiveUser = getEffectiveUser(caller);
    switch (vaultPushData.get(effectiveUser)) {
      case (?data) {
        vaultPushData.remove(effectiveUser);
        ?data
      };
      case (null) { null };
    };
  };

  public query ({ caller }) func getPluginBindingStatus() : async Bool {
    var found = false;
    for ((_, user) in pluginBindings.entries()) {
      if (user == caller) { found := true };
    };
    found;
  };

  public query ({ caller }) func getBoundPluginKeys() : async [Principal] {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only authenticated users can view bound keys");
    };
    let keys = List.empty<Principal>();
    for ((pluginKey, user) in pluginBindings.entries()) {
      if (user == caller) { keys.add(pluginKey) };
    };
    keys.toArray();
  };

  public shared ({ caller }) func revokePluginBinding(pluginKey : Principal) : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only authenticated users can revoke bindings");
    };
    switch (pluginBindings.get(pluginKey)) {
      case (?user) {
        if (user != caller) { Runtime.trap("Cannot revoke a binding that belongs to another user") };
        pluginBindings.remove(pluginKey);
      };
      case (null) { Runtime.trap("Plugin key not found in active bindings") };
    };
  };

  public shared ({ caller }) func requestPluginBinding(pluginPubKey : Principal, forPrincipal : Principal) : async () {
    if (pluginPubKey != caller) {
      Runtime.trap("Unauthorized: Only the plugin key can request binding for itself");
    };
    switch (pluginBindings.get(pluginPubKey)) {
      case (?_) { Runtime.trap("Plugin is already bound") };
      case (null) {};
    };
    let existing = switch (pendingPluginBindings.get(forPrincipal)) {
      case (null) { List.empty<Principal>() };
      case (?list) { list };
    };
    let alreadyPending = existing.find(func(p : Principal) : Bool { p == pluginPubKey });
    switch (alreadyPending) {
      case (null) { existing.add(pluginPubKey) };
      case (?_) { return };
    };
    pendingPluginBindings.add(forPrincipal, existing);
  };

  // USER PROFILES
  func mergeProfile(principal : Principal) : ?UserProfile {
    switch (userProfiles.get(principal)) {
      case (null) { null };
      case (?p) {
        let extras : ProfileExtras = switch (userProfileExtras.get(principal)) {
          case (null) { { affiliation = null; identifier = null } };
          case (?e) { e };
        };
        ?{
          name = p.name;
          socialUrl = p.socialUrl;
          affiliation = extras.affiliation;
          identifier = extras.identifier;
        };
      };
    };
  };

  public query ({ caller }) func getCallerUserProfile() : async ?UserProfile {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only users can access profiles");
    };
    mergeProfile(caller);
  };

  public query ({ caller }) func getUserProfile(user : Principal) : async ?UserProfile {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only authenticated users can access profiles");
    };
    if (caller != user and not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: Can only view your own profile unless you are an admin");
    };
    mergeProfile(user);
  };

  public shared ({ caller }) func saveCallerUserProfile(profile : UserProfile) : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only users can save profiles");
    };
    userProfiles.add(caller, {
      name = profile.name;
      socialUrl = profile.socialUrl;
    });
    userProfileExtras.add(caller, {
      affiliation = profile.affiliation;
      identifier = profile.identifier;
    });
    userLastSeen.add(caller, Time.now());
  };

  // PRESENCE / MEMBERS
  public shared ({ caller }) func reportPresence() : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only users can report presence");
    };
    let now = Time.now();
    let minGap : Int = 15_000_000_000;
    let last = switch (userLastSeen.get(caller)) {
      case (null) { 0 };
      case (?t) { t };
    };
    if (now - last > minGap) {
      userLastSeen.add(caller, now);
    };
  };

  public query ({ caller }) func getMembers() : async [MemberEntry] {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only users can view members");
    };
    let now = Time.now();
    let window : Int = 75_000_000_000;
    let members = List.empty<MemberEntry>();
    for ((principal, profile) in userProfiles.entries()) {
      let last = switch (userLastSeen.get(principal)) {
        case (null) { 0 };
        case (?t) { t };
      };
      members.add({ name = profile.name; online = now - last < window });
    };
    members.toArray();
  };

  // CREATION & UPDATE OPERATIONS
  public shared ({ caller }) func createCuration(name : Text, customAttributes : [WeightedAttribute]) : async NodeId {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only authenticated users can create curations");
    };

    let id = generateId("curation", name, caller);
    let newCuration = {
      id;
      name;
      creator = caller;
      customAttributes;
      sources = [];
      timestamps = {
        createdAt = Time.now();
      };
    };
    curationMap.add(id, newCuration);

    id;
  };

  public shared ({ caller }) func createSwarm(name : Text, tags : [Tag], parentCurationId : NodeId, customAttributes : [WeightedAttribute]) : async NodeId {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only authenticated users can create swarms");
    };

    switch (curationMap.get(parentCurationId)) {
      case (null) {
        Runtime.trap("Parent curation does not exist");
      };
      case (_) {};
    };

    let id = generateId("swarm", name, caller);
    let newSwarm : Swarm = {
      id;
      name;
      tags;
      parentCurationId;
      creator = caller;
      customAttributes;
      sources = [];
      timestamps = {
        createdAt = Time.now();
      };
      forkSource = null;
      forkPrincipal = null;
    };
    swarmMap.add(id, newSwarm);

    id;
  };

  public shared ({ caller }) func createLocation(
    title : Text,
    customAttributes : [WeightedAttribute],
    parentSwarmId : NodeId
  ) : async NodeId {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only authenticated users can create locations");
    };

    switch (swarmMap.get(parentSwarmId)) {
      case (null) { Runtime.trap("Parent swarm does not exist") };
      case (_) {};
    };

    let finalTitle = title.trim(#char ' ');

    let id = generateId("location", finalTitle, caller);

    let newLocation = {
      id;
      title = finalTitle;
      customAttributes;
      sources = [];
      parentSwarmId;
      creator = caller;
      timestamps = {
        createdAt = Time.now();
      };
    };
    locationMap.add(id, newLocation);

    id;
  };

  public shared ({ caller }) func createInterpretationToken(
    title : Text,
    content : Text,
    parentLawTokenId : NodeId,
    customAttributes : [WeightedAttribute]
  ) : async NodeId {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only authenticated users can create interpretation tokens");
    };

    if (not lawTokenMap.containsKey(parentLawTokenId)) {
      Runtime.trap("Parent law token does not exist");
    };

    let id = generateId("interpretationToken", title, caller);
    let newInterpretationToken = {
      id;
      title;
      contentVersions = [{ content; contributor = caller; timestamp = Time.now() }];
      parentLawTokenId;
      customAttributes;
      sources = [];
      creator = caller;
      timestamps = {
        createdAt = Time.now();
      };
    };
    interpretationTokenMap.add(id, newInterpretationToken);

    id;
  };

  // MEMBERSHIP OPERATIONS

  func updateBuzzScore(user : Principal, delta : Int) {
    let currentBalance = switch (buzzScores.get(user)) {
      case (null) { 0 };
      case (?balance) { balance };
    };
    buzzScores.add(user, currentBalance + delta);
  };

  func blobToHex(b : Blob, start : Nat, len : Nat) : Text {
    let bytes = b.toArray();
    var result = "";
    var i = start;
    let end = if (start + len > bytes.size()) bytes.size() else start + len;
    while (i < end) {
      let byte = bytes[i];
      result #= HEX_CHARS[(byte >> 4).toNat()] # HEX_CHARS[(byte & 0x0f).toNat()];
      i += 1;
    };
    result
  };

  public shared (msg) func generateBuzzSecret(score : Int) : async Text {
    let hex = blobToHex(await Random.blob(), 0, 8);
    let secretId = "buzz-" # msg.caller.toText() # "-" # Time.now().toText() # "-" # hex;
    let now = Time.now();
    let expiryTime = now + 86_400_000_000_000;
    let record : BuzzSecretRecord = {
      points = score * BUZZ_DECIMALS;
      createdAt = now;
      expiresAt = expiryTime;
      isUsed = false;
    };
    buzzSecrets.add(secretId, record);
    secretId;
  };

  func generateInviteCodesWithPoints(
    caller : Principal,
    count : Nat,
    validDays : Nat,
    points : Int
  ) : async [Text] {
    let codesBuffer = List.empty<Text>();
    let now = Time.now();
    let expiryTime = now + validDays * 86_400_000_000_000;
    let randomBlob = await Random.blob();
    let baseBytes = randomBlob.toArray();
    var i = 0;
    while (i < count) {
      let offset = (i * 4) % 28;
      let b0 = baseBytes[offset] ^ Nat8.fromNat(i % 256);
      let b1 = baseBytes[offset + 1] ^ Nat8.fromNat((i / 256) % 256);
      let hex = HEX_CHARS[(b0 >> 4).toNat()] # HEX_CHARS[(b0 & 0x0f).toNat()]
             # HEX_CHARS[(b1 >> 4).toNat()] # HEX_CHARS[(b1 & 0x0f).toNat()];
      let secretId = "invite-" # caller.toText() # "-" # now.toText() # "-" # i.toText() # "-" # hex;
      let rec : BuzzSecretRecord = {
        points;
        createdAt = now;
        expiresAt = expiryTime;
        isUsed = false;
      };
      buzzSecrets.add(secretId, rec);
      codesBuffer.add(secretId);
      i += 1;
    };
    codesBuffer.toArray();
  };

  public shared (msg) func generateInviteCodes(count : Nat, validDays : Nat) : async [Text] {
    if (not AccessControl.isAdmin(accessControlState, msg.caller)) {
      Runtime.trap("Unauthorized: Only admins can generate invite codes");
    };
    await generateInviteCodesWithPoints(
      msg.caller,
      count,
      validDays,
      500 * BUZZ_DECIMALS,
    );
  };

  public shared (msg) func generateSpecialBuzzCode(validDays : Nat) : async Text {
    if (not AccessControl.isAdmin(accessControlState, msg.caller)) {
      Runtime.trap("Unauthorized: Only admins can generate invite codes");
    };
    let codes = await generateInviteCodesWithPoints(
      msg.caller,
      1,
      validDays,
      50_000 * BUZZ_DECIMALS,
    );
    codes[0];
  };

  public shared (msg) func redeemBuzzSecret(secret : Text) : async { #ok : Text; #err : Text } {
    if (msg.caller.isAnonymous()) {
      return #err("Authentication required");
    };
    switch (buzzSecrets.get(secret)) {
      case (null) { #err("Invalid secret code") };
      case (?record) {
        if (record.isUsed) {
          return #err("Secret code already used");
        };
        if (Time.now() >= record.expiresAt) {
          return #err("Secret code has expired");
        };
        updateBuzzScore(msg.caller, record.points);
        buzzSecrets.add(secret, { record with isUsed = true });
        #ok("Added " # (record.points / 10).toText() # " Buzz to your wallet");
      };
    };
  };



  func generateId(nodeType : Text, name : Text, creator : Principal) : NodeId {
    nodeType # "-" # name # "-" # creator.toText() # "-" # Time.now().toText()
  };

  // ─── Helper: aggregate weightedLabels into single edgeLabel for display ───────
  func aggregateWeightedLabels(weightedLabels : [WeightedValue]) : Text {
    if (weightedLabels.size() == 0) { return "" };
    // Return the label with the highest weight; on tie return first
    var bestLabel = weightedLabels[0].value;
    var bestWeight = weightedLabels[0].weight;
    for (wv in weightedLabels.values()) {
      if (wv.weight > bestWeight) {
        bestLabel := wv.value;
        bestWeight := wv.weight;
      };
    };
    bestLabel;
  };

  // ─── Helper: mergeWeightedAttributes ─────────────────────────────────────────
  func mergeWeightedAttributes(existing : [WeightedAttribute], newAttributes : [(Text, [Text])]) : [WeightedAttribute] {
    // Build mutable map: key -> (value -> weight)
    let keyMap = Map.empty<Text, Map.Map<Text, Nat>>();
    for (wa in existing.values()) {
      let valueMap = Map.empty<Text, Nat>();
      for (wv in wa.weightedValues.values()) {
        valueMap.add(wv.value, wv.weight);
      };
      keyMap.add(wa.key, valueMap);
    };

    for ((key, values) in newAttributes.values()) {
      switch (keyMap.get(key)) {
        case (?valueMap) {
          // Key exists — add only genuinely new values (do not increment existing weights)
          for (v in values.values()) {
            switch (valueMap.get(v)) {
              case (?_) { /* already exists — keep existing weight unchanged */ };
              case (null) { valueMap.add(v, 1) };
            };
          };
        };
        case (null) {
          // New key
          let valueMap = Map.empty<Text, Nat>();
          for (v in values.values()) {
            valueMap.add(v, 1);
          };
          keyMap.add(key, valueMap);
        };
      };
    };

    // Convert back to [WeightedAttribute]
    let result = List.empty<WeightedAttribute>();
    for ((key, valueMap) in keyMap.entries()) {
      let wvList = List.empty<WeightedValue>();
      for ((v, w) in valueMap.entries()) {
        wvList.add({ value = v; weight = w });
      };
      result.add({ key; weightedValues = wvList.toArray() });
    };
    result.toArray();
  };

  // ─── Helper: mergeSources ────────────────────────────────────────────────
  func mergeSources(existing : [SourceRef], newSrcs : [SourceRef]) : [SourceRef] {
    let keyMap = Map.empty<Text, Bool>();
    let result = List.empty<SourceRef>();
    for (src in existing.values()) {
      let key = src.name # "|" # src.url;
      keyMap.add(key, true);
      result.add(src);
    };
    for (src in newSrcs.values()) {
      let key = src.name # "|" # src.url;
      switch (keyMap.get(key)) {
        case (null) {
          keyMap.add(key, true);
          result.add(src);
        };
        case (?_) {};
      };
    };
    result.toArray();
  };

  // ─── Helper: countNewSources ───────────────────────────────────────────────
  func countNewSources(existingSrcs : [SourceRef], newSrcs : [SourceRef]) : Nat {
    let keyMap = Map.empty<Text, Bool>();
    for (src in existingSrcs.values()) {
      keyMap.add(src.name # "|" # src.url, true);
    };
    var count = 0;
    for (src in newSrcs.values()) {
      let key = src.name # "|" # src.url;
      switch (keyMap.get(key)) {
        case (null) {
          keyMap.add(key, true);
          count += 1;
        };
        case (?_) {};
      };
    };
    count
  };

  // ─── Helper: computeNewSources ──────────────────────────────────────────────
  func computeNewSources(existingSrcs : [SourceRef], newSrcs : [SourceRef]) : [SourceRef] {
    let keyMap = Map.empty<Text, Bool>();
    for (src in existingSrcs.values()) {
      keyMap.add(src.name # "|" # src.url, true);
    };
    let result = List.empty<SourceRef>();
    for (src in newSrcs.values()) {
      let key = src.name # "|" # src.url;
      switch (keyMap.get(key)) {
        case (null) {
          result.add(src);
        };
        case (?_) {};
      };
    };
    result.toArray();
  };

  // ─── Helper: mergeEdgeLabels ──────────────────────────────────────────────────
  func mergeEdgeLabels(existing : [WeightedValue], newLabels : [Text]) : [WeightedValue] {
    let labelMap = Map.empty<Text, Nat>();
    for (wv in existing.values()) {
      labelMap.add(wv.value, wv.weight);
    };
    for (lbl in newLabels.values()) {
      switch (labelMap.get(lbl)) {
        case (?w) { labelMap.add(lbl, w + 1) };
        case (null) { labelMap.add(lbl, 1) };
      };
    };
    let result = List.empty<WeightedValue>();
    for ((v, w) in labelMap.entries()) {
      result.add({ value = v; weight = w });
    };
    result.toArray();
  };

  // ─── Helper: appendContentVersion ────────────────────────────────────────────
  func appendContentVersion(existing : [ContentVersion], newContent : Text, contributor : Principal) : [ContentVersion] {
    let newVersion : ContentVersion = {
      content = newContent;
      contributor;
      timestamp = Time.now();
    };
    existing.concat([newVersion]);
  };

  // ─── Helper: convert [(Text,[Text])] attributes to [WeightedAttribute] at weight=1
  func attributesToWeighted(attributes : [(Text, [Text])]) : [WeightedAttribute] {
    let result = List.empty<WeightedAttribute>();
    for ((key, values) in attributes.values()) {
      let wvList = List.empty<WeightedValue>();
      for (v in values.values()) {
        wvList.add({ value = v; weight = 1 });
      };
      result.add({ key; weightedValues = wvList.toArray() });
    };
    result.toArray();
  };

  // ─── Helper: compute final weighted values for a single key after merge ──────
  func computeNewWeightedValuesForKey(existing : [WeightedAttribute], key : Text, newValues : [Text]) : [WeightedValue] {
    // Find existing weighted values for this key
    var existingWvs : [WeightedValue] = [];
    for (wa in existing.values()) {
      if (wa.key == key) { existingWvs := wa.weightedValues };
    };
    // Simulate the merge for this key
    let resultMap = Map.empty<Text, Nat>();
    for (wv in existingWvs.values()) {
      resultMap.add(wv.value, wv.weight);
    };
    for (v in newValues.values()) {
      let currentWeight = switch (resultMap.get(v)) {
        case (?w) { w };
        case (null) { 0 };
      };
      resultMap.add(v, if (currentWeight == 0) { 1 } else { currentWeight });
    };
    let result = List.empty<WeightedValue>();
    for ((value, weight) in resultMap.entries()) {
      result.add({ value; weight });
    };
    result.toArray();
  };

  // ─── Helper: compute attribute changes for preview ───────────────────────────
  func computeAttributeChanges(existing : [WeightedAttribute], newAttributes : [(Text, [Text])]) : [AttributeChange] {
    let changes = List.empty<AttributeChange>();
    let existingKeyMap = Map.empty<Text, [WeightedValue]>();
    for (wa in existing.values()) {
      existingKeyMap.add(wa.key, wa.weightedValues);
    };
    for ((key, values) in newAttributes.values()) {
      let oldValues = switch (existingKeyMap.get(key)) {
        case (?wvs) { wvs };
        case (null) { [] };
      };
      let hasDiff = switch (existingKeyMap.get(key)) {
        case (null) { true };
        case (?wvs) {
          var found = false;
          label diffCheck for (v in values.values()) {
            var valueExists = false;
            for (wv in wvs.values()) {
              if (wv.value == v) { valueExists := true };
            };
            if (not valueExists) { found := true; break diffCheck };
          };
          found
        };
      };
      if (hasDiff) {
        let newWeightedValues = computeNewWeightedValuesForKey(existing, key, values);
        changes.add({ key; oldValues; newValues = values; newWeightedValues });
      };
    };
    changes.toArray();
  };

  // ─── Helper: check if attributes have actual value changes ──────────────────
  func hasActualChanges(existingAttrs : [WeightedAttribute], newAttrs : [(Text, [Text])]) : Bool {
    for ((key, values) in newAttrs.values()) {
      // Find matching WeightedAttribute in existing
      var foundExisting : ?WeightedAttribute = null;
      for (wa in existingAttrs.values()) {
        if (wa.key == key) { foundExisting := ?wa };
      };
      switch (foundExisting) {
        case (null) {
          // Key doesn't exist in existing → that's a change
          return true;
        };
        case (?wa) {
          // Key exists: check if any new value is missing from existing weightedValues
          for (newVal in values.values()) {
            var found = false;
            for (wv in wa.weightedValues.values()) {
              if (wv.value == newVal) { found := true };
            };
            if (not found) { return true };
          };
        };
      };
    };
    false
  };

  // ─── Helper: build full hierarchical path ────────────────────────────────────
  func buildFullPath(parentPath : ?Text, name : Text) : Text {
    switch (parentPath) {
      case (null) { name };
      case (?p) { p # "@" # name };
    };
  };

  // ─── Helper: check if a node belongs to a specific published graph ────────────
  // Traces the node's root curation ID and checks curationToPublishedGraphId.
  func belongsToPublishedGraph(nodeId : NodeId, publishedId : Text) : Bool {
    // Step 1: check if nodeId itself is a curation
    switch (curationToPublishedGraphId.get(nodeId)) {
      case (?pid) { return pid == publishedId };
      case (null) {};
    };
    // Step 2: try swarm -> parentCurationId
    switch (swarmMap.get(nodeId)) {
      case (?swarm) {
        switch (curationToPublishedGraphId.get(swarm.parentCurationId)) {
          case (?pid) { return pid == publishedId };
          case (null) { return false };
        };
      };
      case (null) {};
    };
    // Step 3: try location -> parentSwarmId -> parentCurationId
    switch (locationMap.get(nodeId)) {
      case (?location) {
        switch (swarmMap.get(location.parentSwarmId)) {
          case (?swarm) {
            switch (curationToPublishedGraphId.get(swarm.parentCurationId)) {
              case (?pid) { return pid == publishedId };
              case (null) { return false };
            };
          };
          case (null) { return false };
        };
      };
      case (null) {};
    };
    // Step 4: try lawToken -> parentLocationId -> parentSwarmId -> parentCurationId
    switch (lawTokenMap.get(nodeId)) {
      case (?lt) {
        switch (locationMap.get(lt.parentLocationId)) {
          case (?location) {
            switch (swarmMap.get(location.parentSwarmId)) {
              case (?swarm) {
                switch (curationToPublishedGraphId.get(swarm.parentCurationId)) {
                  case (?pid) { return pid == publishedId };
                  case (null) { return false };
                };
              };
              case (null) { return false };
            };
          };
          case (null) { return false };
        };
      };
      case (null) {};
    };
    // Step 5: try interpToken -> parentLawTokenId -> ... -> parentCurationId
    switch (interpretationTokenMap.get(nodeId)) {
      case (?it) {
        switch (lawTokenMap.get(it.parentLawTokenId)) {
          case (?lt) {
            switch (locationMap.get(lt.parentLocationId)) {
              case (?location) {
                switch (swarmMap.get(location.parentSwarmId)) {
                  case (?swarm) {
                    switch (curationToPublishedGraphId.get(swarm.parentCurationId)) {
                      case (?pid) { return pid == publishedId };
                      case (null) { return false };
                    };
                  };
                  case (null) { return false };
                };
              };
              case (null) { return false };
            };
          };
          case (null) {
            // Parent is not a law token — could be swarm, location, or curation
            if (belongsToPublishedGraph(it.parentLawTokenId, publishedId)) { return true };
          };
        };
      };
      case (null) {};
    };
    false
  };

  // ─── Helper: detect changes between two SourceRef arrays (set-based) ──────────
  func hasSourceChanges(existingSrcs : [SourceRef], newSrcs : [SourceRef]) : Bool {
    if (existingSrcs.size() != newSrcs.size()) { return true };
    let keyMap = Map.empty<Text, Bool>();
    for (src in existingSrcs.values()) {
      keyMap.add(src.name # "|" # src.url, true);
    };
    for (src in newSrcs.values()) {
      switch (keyMap.get(src.name # "|" # src.url)) {
        case (null) { return true };
        case (?_) {};
      };
    };
    false
  };

  // Derives parent full path by stripping the last @-segment from node.id.
  // Primary lookup — avoids bare-name map collisions when siblings share names.
  func parentPathFromId(nodeId : ?Text) : ?Text {
    switch (nodeId) {
      case (null) { null };
      case (?id) {
        let segIter = id.split(#char '@');
        let segments = List.empty<Text>();
        for (seg in segIter) { segments.add(seg) };
        let allSegs = segments.toArray();
        if (allSegs.size() <= 1) { return null };
        var path = allSegs[0];
        var i = 1;
        while (i < allSegs.size() - 1) {
          path := path # "@" # allSegs[i];
          i += 1;
        };
        ?path
      };
    };
  };

  // ─── Helper: scope-aware edge target resolution ───────────────────────────────
  // Tries: hierarchical scope walk first → simple name fallback
  func resolveEdgeTarget(targetName : Text, sourceFullPath : Text, nameToId : Map.Map<Text, NodeId>) : ?NodeId {
    // 1. Split source path into segments and walk up hierarchy first
    let segIter = sourceFullPath.split(#char '@');
    let segments = List.empty<Text>();
    for (seg in segIter) {
      segments.add(seg);
    };
    let allSegs = segments.toArray();
    // Try from parent (n-1 segments) up to root (1 segment)
    var level = allSegs.size();
    // level represents how many leading segments to join as the scope prefix
    // We want to try from the direct parent scope down to the root
    while (level > 0) {
      level -= 1;
      var path = allSegs[0];
      var i = 1;
      while (i < level) {
        path := path # "@" # allSegs[i];
        i += 1;
      };
      let candidateKey = if (level == 0) { targetName } else { path # "@" # targetName };
      if (candidateKey != targetName) {
        switch (nameToId.get(candidateKey)) {
          case (?id) { return ?id };
          case (null) {};
        };
      };
    };
    // 2. Simple name fallback
    switch (nameToId.get(targetName)) {
      case (?id) { return ?id };
      case (null) {};
    };
    null
  };
  // ─── Helper: detect if input is extending an existing published graph ──────
  func detectExtension(
    input : PublishSourceGraphInput,
    curations : Map.Map<NodeId, Curation>,
    curationToPublished : Map.Map<NodeId, Text>,
    publishedGraphs : Map.Map<Text, PublishedSourceGraphMeta>
  ) : (Bool, ?Text) {
    // Find first curation node in input
    var curationNode : ?SourceGraphNodeInput = null;
    for (node in input.nodes.values()) {
      if (node.nodeType == "curation" and curationNode == null) {
        curationNode := ?node;
      };
    };
    switch (curationNode) {
      case (null) { return (false, null) };
      case (?cn) {
        // Iterate through curationMap looking for name match
        var result : (Bool, ?Text) = (false, null);
        for ((cid, existingCuration) in curations.entries()) {
          if (existingCuration.name == cn.name and result.0 == false) {
            switch (curationToPublished.get(cid)) {
              case (?pid) {
                // Validate the published graph still exists
                switch (publishedGraphs.get(pid)) {
                  case (?_meta) { result := (true, ?pid) };
                  case (null) {};
                };
              };
              case (null) {};
            };
          };
        };
        result
      };
    };
  };


  // ── Top-level attribute/source counting helpers (shared by previewLogic and commitPublish) ──
  func countNewAttributes(existingAttrs : [WeightedAttribute], inputAttrs : [(Text, [Text])]) : Nat {
    var count = 0;
    for ((key, values) in inputAttrs.values()) {
      let found = existingAttrs.find(func(wa : WeightedAttribute) : Bool { wa.key == key });
      switch (found) {
        case (null) { count += values.size() };
        case (?wa) {
          for (v in values.values()) {
            let exists = wa.weightedValues.find(func(wv : WeightedValue) : Bool { wv.value == v });
            switch (exists) {
              case (null) { count += 1 };
              case (?_) {};
            };
          };
        };
      };
    };
    count
  };

  func countRawAttributes(attrs : [(Text, [Text])]) : Nat {
    var count = 0;
    for ((_, values) in attrs.values()) { count += values.size() };
    count
  };

  // Per-call lookup indexes for existing graph nodes. These avoid O(N^2)
  // scans when publishing against a large existing graph.
  func addChildIndex(
    index : Map.Map<Text, Map.Map<Text, NodeId>>,
    parentId : Text,
    name : Text,
    id : NodeId
  ) {
    let inner = switch (index.get(parentId)) {
      case (?m) { m };
      case (null) {
        let m = Map.empty<Text, NodeId>();
        index.add(parentId, m);
        m;
      };
    };
    inner.add(name, id);
  };

  func findChildIndex(
    index : Map.Map<Text, Map.Map<Text, NodeId>>,
    parentId : Text,
    name : Text
  ) : ?NodeId {
    switch (index.get(parentId)) {
      case (null) { null };
      case (?m) { m.get(name) };
    };
  };

  func buildCurationNameIndex() : Map.Map<Text, NodeId> {
    let index = Map.empty<Text, NodeId>();
    for ((id, curation) in curationMap.entries()) {
      index.add(curation.name, id);
    };
    index;
  };

  func buildSwarmIndex() : Map.Map<Text, Map.Map<Text, NodeId>> {
    let index = Map.empty<Text, Map.Map<Text, NodeId>>();
    for ((id, swarm) in swarmMap.entries()) {
      addChildIndex(index, swarm.parentCurationId, swarm.name, id);
    };
    index;
  };

  func buildLocationIndex() : Map.Map<Text, Map.Map<Text, NodeId>> {
    let index = Map.empty<Text, Map.Map<Text, NodeId>>();
    for ((id, location) in locationMap.entries()) {
      addChildIndex(index, location.parentSwarmId, location.title, id);
    };
    index;
  };

  func buildLawTokenIndex() : Map.Map<Text, Map.Map<Text, NodeId>> {
    let index = Map.empty<Text, Map.Map<Text, NodeId>>();
    for ((id, lawToken) in lawTokenMap.entries()) {
      addChildIndex(index, lawToken.parentLocationId, lawToken.tokenLabel, id);
    };
    index;
  };

  func buildInterpTokenIndex() : Map.Map<Text, Map.Map<Text, NodeId>> {
    let index = Map.empty<Text, Map.Map<Text, NodeId>>();
    for ((id, interp) in interpretationTokenMap.entries()) {
      addChildIndex(index, interp.parentLawTokenId, interp.title, id);
    };
    index;
  };

  func previewLogic(
    caller : Principal,
    input : PublishSourceGraphInput,
    existingMappings : [(Text, NodeId)]
  ) : PublishPreviewResult {
    let nodeOps = List.empty<NodeOperation>();
    let edgeOps = List.empty<EdgeOperation>();
    var nodesToCreate : Nat = 0;
    var nodesToUpdate : Nat = 0;
    var edgesToCreate : Nat = 0;
    var edgesToUpdate : Nat = 0;
    var hierarchyEdgesToCreate : Nat = 0;
    var curationsToCreate : Nat = 0;
    var swarmsToCreate : Nat = 0;
    var locationsToCreate : Nat = 0;
    var lawEntitiesToCreate : Nat = 0;
    var interpEntitiesToCreate : Nat = 0;
    var attributesAdded : Nat = 0;
    var sourcesAdded : Nat = 0;

    // ── Extension detection ──────────────────────────────────────────────────
    let (isExtension, publishedGraphId) = detectExtension(
      input, curationMap, curationToPublishedGraphId, publishedSourceGraphs
    );
    ignore isExtension;

    // Build name -> NodeId from existingMappings
    let nameToId = Map.empty<Text, NodeId>();
    for ((name, id) in existingMappings.values()) {
      nameToId.add(name, id);
    };

    // Track simple name -> full path for scope-aware edge resolution
    let simpleToFullPath = Map.empty<Text, Text>();

    // Build node input lookup for hierarchy checks
    let nodeInputMap = Map.empty<Text, SourceGraphNodeInput>();
    for (node in input.nodes.values()) {
      let mapKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
      nodeInputMap.add(mapKey, node);
      nodeInputMap.add(node.name, node);
    };

    // Build lookup indexes once so each input node is matched in O(log N)
    // instead of scanning the whole existing collections.
    let curationIndex = buildCurationNameIndex();
    let swarmIndex = buildSwarmIndex();
    let locationIndex = buildLocationIndex();
    let lawTokenIndex = buildLawTokenIndex();
    let interpTokenIndex = buildInterpTokenIndex();
    let matchedExistingNodes = Set.empty<NodeId>();

    // Separate nodes by type
    let curationNodes = input.nodes.filter(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "curation" });
    let swarmNodes = input.nodes.filter(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "swarm" });
    let locationNodes = input.nodes.filter(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "location" });
    let lawEntityNodes = input.nodes.filter(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "lawEntity" });
    let interpEntityNodes = input.nodes.filter(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "interpEntity" });

    // ── Process curations ────────────────────────────────────────────────────
    for (node in curationNodes.values()) {
      let fullPath = buildFullPath(null, node.name);
      let foundId = curationIndex.get(node.name);
      let foundCuration = switch (foundId) {
        case (?id) { curationMap.get(id) };
        case (null) { null };
      };
      switch (foundId) {
        case (?existingId) {
          noteMatchedExistingNode(existingId, publishedGraphId, matchedExistingNodes);
          nameToId.add(node.name, existingId);
          nameToId.add(fullPath, existingId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, existingId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          switch (publishedGraphId) {
            case (?pid) {
              let belongs = belongsToPublishedGraph(existingId, pid);
              if (belongs) {
                let existingAttrs = switch (foundCuration) { case (?c) { c.customAttributes }; case (null) { [] } };
                let existingSrcs = switch (foundCuration) { case (?c) { c.sources }; case (null) { [] } };
                let hasSrcChanges = hasSourceChanges(existingSrcs, node.sources);
                let hasChanges = hasActualChanges(existingAttrs, node.attributes) or hasSrcChanges;
                if (hasChanges) {
                  let changes = computeAttributeChanges(existingAttrs, node.attributes);
                  let srcChanges = if (hasSrcChanges) { computeNewSources(existingSrcs, node.sources) } else { [] };
                  nodeOps.add({
                    nodeType = "curation";
                    localName = node.name;
                    backendId = ?existingId;
                    parentName = null;
                    action = #update(changes);
                    attributes = node.attributes;
                    sourceChanges = srcChanges;
                  });
                  nodesToUpdate += 1;
                  attributesAdded += countNewAttributes(existingAttrs, node.attributes);
                  sourcesAdded += countNewSources(existingSrcs, node.sources);
                };
                // If no changes: skip entirely (no op, no count)
              } else {
                // Belongs to a different published graph → treat as create (fork)
                nodeOps.add({
                  nodeType = "curation";
                  localName = node.name;
                  backendId = null;
                  parentName = null;
                  action = #create;
                   attributes = node.attributes;
                   sourceChanges = node.sources;
                });
                nodesToCreate += 1;
                attributesAdded += countRawAttributes(node.attributes);
                sourcesAdded += node.sources.size();
              };
            };
            case (null) {
              // No published graph match → first publish, treat as create
              nodeOps.add({
                nodeType = "curation";
                localName = node.name;
                backendId = ?existingId;
                parentName = null;
                action = #create;
                 attributes = node.attributes;
                 sourceChanges = node.sources;
              });
              nodesToCreate += 1;
              attributesAdded += countRawAttributes(node.attributes);
              sourcesAdded += node.sources.size();
            };
          };
        };
        case (null) {
          let placeholderId = "preview-" # node.name;
          nameToId.add(node.name, placeholderId);
          nameToId.add(fullPath, placeholderId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, placeholderId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeOps.add({
            nodeType = "curation";
            localName = node.name;
            backendId = null;
            parentName = null;
            action = #create;
             attributes = node.attributes;
             sourceChanges = node.sources;
          });
          nodesToCreate += 1;
          curationsToCreate += 1;
          attributesAdded += countRawAttributes(node.attributes);
          sourcesAdded += node.sources.size();
        };
      };
    };

    // ── Process swarms ───────────────────────────────────────────────────────
    for (node in swarmNodes.values()) {
      let parentName = switch (node.parentName) {
        case (null) { "" };
        case (?pn) { pn };
      };
      let parentFullPath = switch (simpleToFullPath.get(parentName)) {
        case (?fp) { fp };
        case (null) { parentName };
      };
      let fullPath = buildFullPath(?parentFullPath, node.name);
      let parentId = switch (nameToId.get(parentFullPath)) {
        case (null) { "" };
        case (?pid) { pid };
      };
      let foundId = findChildIndex(swarmIndex, parentId, node.name);
      let foundSwarm = switch (foundId) {
        case (?id) { swarmMap.get(id) };
        case (null) { null };
      };
      switch (foundId) {
        case (?existingId) {
          noteMatchedExistingNode(existingId, publishedGraphId, matchedExistingNodes);
          nameToId.add(node.name, existingId);
          nameToId.add(fullPath, existingId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, existingId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          switch (publishedGraphId) {
            case (?pid) {
              let belongs = belongsToPublishedGraph(existingId, pid);
              if (belongs) {
                let existingAttrs = switch (foundSwarm) { case (?s) { s.customAttributes }; case (null) { [] } };
                let existingSrcs = switch (foundSwarm) { case (?s) { s.sources }; case (null) { [] } };
                let hasSrcChanges = hasSourceChanges(existingSrcs, node.sources);
                let hasChanges = hasActualChanges(existingAttrs, node.attributes) or hasSrcChanges;
                if (hasChanges) {
                  let changes = computeAttributeChanges(existingAttrs, node.attributes);
                  let srcChanges = if (hasSrcChanges) { computeNewSources(existingSrcs, node.sources) } else { [] };
                  nodeOps.add({
                    nodeType = "swarm";
                    localName = node.name;
                    backendId = ?existingId;
                    parentName = node.parentName;
                    action = #update(changes);
                    attributes = node.attributes;
                    sourceChanges = srcChanges;
                  });
                  nodesToUpdate += 1;
                  attributesAdded += countNewAttributes(existingAttrs, node.attributes);
                  sourcesAdded += countNewSources(existingSrcs, node.sources);
                };
              } else {
                nodeOps.add({
                  nodeType = "swarm";
                  localName = node.name;
                  backendId = null;
                  parentName = node.parentName;
                  action = #create;
                   attributes = node.attributes;
                   sourceChanges = node.sources;
                });
                nodesToCreate += 1;
                attributesAdded += countRawAttributes(node.attributes);
                sourcesAdded += node.sources.size();
              };
            };
            case (null) {
              nodeOps.add({
                nodeType = "swarm";
                localName = node.name;
                backendId = ?existingId;
                parentName = node.parentName;
                action = #create;
                 attributes = node.attributes;
                 sourceChanges = node.sources;
              });
              nodesToCreate += 1;
              attributesAdded += countRawAttributes(node.attributes);
              sourcesAdded += node.sources.size();
            };
          };
        };
        case (null) {
          let placeholderId = "preview-" # node.name;
          nameToId.add(node.name, placeholderId);
          nameToId.add(fullPath, placeholderId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, placeholderId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          nodeOps.add({
            nodeType = "swarm";
            localName = node.name;
            backendId = null;
            parentName = node.parentName;
            action = #create;
             attributes = node.attributes;
             sourceChanges = node.sources;
          });
          nodesToCreate += 1;
          swarmsToCreate += 1;
          attributesAdded += countRawAttributes(node.attributes);
          sourcesAdded += node.sources.size();
        };
      };
    };

    // ── Process locations ────────────────────────────────────────────────────
    for (node in locationNodes.values()) {
      let parentName = switch (node.parentName) {
        case (null) { "" };
        case (?pn) { pn };
      };
      let parentFullPath = switch (simpleToFullPath.get(parentName)) {
        case (?fp) { fp };
        case (null) { parentName };
      };
      let fullPath = buildFullPath(?parentFullPath, node.name);
      let parentId = switch (nameToId.get(parentFullPath)) {
        case (null) { "" };
        case (?pid) { pid };
      };
      let foundId = findChildIndex(locationIndex, parentId, node.name);
      let foundLocation = switch (foundId) {
        case (?id) { locationMap.get(id) };
        case (null) { null };
      };
      switch (foundId) {
        case (?existingId) {
          noteMatchedExistingNode(existingId, publishedGraphId, matchedExistingNodes);
          nameToId.add(node.name, existingId);
          nameToId.add(fullPath, existingId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, existingId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          switch (publishedGraphId) {
            case (?pid) {
              let belongs = belongsToPublishedGraph(existingId, pid);
              if (belongs) {
                let existingAttrs = switch (foundLocation) { case (?l) { l.customAttributes }; case (null) { [] } };
                let existingSrcs = switch (foundLocation) { case (?l) { l.sources }; case (null) { [] } };
                let hasSrcChanges = hasSourceChanges(existingSrcs, node.sources);
                let hasChanges = hasActualChanges(existingAttrs, node.attributes) or hasSrcChanges;
                if (hasChanges) {
                  let changes = computeAttributeChanges(existingAttrs, node.attributes);
                  let srcChanges = if (hasSrcChanges) { computeNewSources(existingSrcs, node.sources) } else { [] };
                  nodeOps.add({
                    nodeType = "location";
                    localName = node.name;
                    backendId = ?existingId;
                    parentName = node.parentName;
                    action = #update(changes);
                    attributes = node.attributes;
                    sourceChanges = srcChanges;
                  });
                  nodesToUpdate += 1;
                  attributesAdded += countNewAttributes(existingAttrs, node.attributes);
                  sourcesAdded += countNewSources(existingSrcs, node.sources);
                };
              } else {
                nodeOps.add({
                  nodeType = "location";
                  localName = node.name;
                  backendId = null;
                  parentName = node.parentName;
                  action = #create;
                   attributes = node.attributes;
                   sourceChanges = node.sources;
                });
                nodesToCreate += 1;
                attributesAdded += countRawAttributes(node.attributes);
                sourcesAdded += node.sources.size();
              };
            };
            case (null) {
              nodeOps.add({
                nodeType = "location";
                localName = node.name;
                backendId = ?existingId;
                parentName = node.parentName;
                action = #create;
                 attributes = node.attributes;
                 sourceChanges = node.sources;
              });
              nodesToCreate += 1;
              attributesAdded += countRawAttributes(node.attributes);
              sourcesAdded += node.sources.size();
            };
          };
        };
        case (null) {
          let placeholderId = "preview-" # node.name;
          nameToId.add(node.name, placeholderId);
          nameToId.add(fullPath, placeholderId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, placeholderId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          nodeOps.add({
            nodeType = "location";
            localName = node.name;
            backendId = null;
            parentName = node.parentName;
            action = #create;
             attributes = node.attributes;
             sourceChanges = node.sources;
          });
          nodesToCreate += 1;
          locationsToCreate += 1;
          attributesAdded += countRawAttributes(node.attributes);
          sourcesAdded += node.sources.size();
        };
      };
    };

    // ── Process law entities ─────────────────────────────────────────────────
    for (node in lawEntityNodes.values()) {
      let parentName = switch (node.parentName) {
        case (null) { "" };
        case (?pn) { pn };
      };
      let parentFullPath = switch (simpleToFullPath.get(parentName)) {
        case (?fp) { fp };
        case (null) { parentName };
      };
      let fullPath = buildFullPath(?parentFullPath, node.name);
      let parentId = switch (nameToId.get(parentFullPath)) {
        case (null) { "" };
        case (?pid) { pid };
      };
      let foundId = findChildIndex(lawTokenIndex, parentId, node.name);
      let foundLawToken = switch (foundId) {
        case (?id) { lawTokenMap.get(id) };
        case (null) { null };
      };
      switch (foundId) {
        case (?existingId) {
          noteMatchedExistingNode(existingId, publishedGraphId, matchedExistingNodes);
          nameToId.add(node.name, existingId);
          nameToId.add(fullPath, existingId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, existingId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          switch (publishedGraphId) {
            case (?pid) {
              let belongs = belongsToPublishedGraph(existingId, pid);
              if (belongs) {
                let existingAttrs = switch (foundLawToken) { case (?lt) { lt.customAttributes }; case (null) { [] } };
                let existingSrcs = switch (foundLawToken) { case (?lt) { lt.sources }; case (null) { [] } };
                let hasSrcChanges = hasSourceChanges(existingSrcs, node.sources);
                let hasChanges = hasActualChanges(existingAttrs, node.attributes) or hasSrcChanges;
                if (hasChanges) {
                  let changes = computeAttributeChanges(existingAttrs, node.attributes);
                  let srcChanges = if (hasSrcChanges) { computeNewSources(existingSrcs, node.sources) } else { [] };
                  nodeOps.add({
                    nodeType = "lawEntity";
                    localName = node.name;
                    backendId = ?existingId;
                    parentName = node.parentName;
                    action = #update(changes);
                    attributes = node.attributes;
                    sourceChanges = srcChanges;
                  });
                  nodesToUpdate += 1;
                  attributesAdded += countNewAttributes(existingAttrs, node.attributes);
                  sourcesAdded += countNewSources(existingSrcs, node.sources);
                };
              } else {
                nodeOps.add({
                  nodeType = "lawEntity";
                  localName = node.name;
                  backendId = null;
                  parentName = node.parentName;
                  action = #create;
                   attributes = node.attributes;
                   sourceChanges = node.sources;
                });
                nodesToCreate += 1;
                attributesAdded += countRawAttributes(node.attributes);
                sourcesAdded += node.sources.size();
              };
            };
            case (null) {
              nodeOps.add({
                nodeType = "lawEntity";
                localName = node.name;
                backendId = ?existingId;
                parentName = node.parentName;
                action = #create;
                 attributes = node.attributes;
                 sourceChanges = node.sources;
              });
              nodesToCreate += 1;
              attributesAdded += countRawAttributes(node.attributes);
              sourcesAdded += node.sources.size();
            };
          };
        };
        case (null) {
          let placeholderId = "preview-" # node.name;
          nameToId.add(node.name, placeholderId);
          nameToId.add(fullPath, placeholderId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, placeholderId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          nodeOps.add({
            nodeType = "lawEntity";
            localName = node.name;
            backendId = null;
            parentName = node.parentName;
            action = #create;
             attributes = node.attributes;
             sourceChanges = node.sources;
          });
          nodesToCreate += 1;
          lawEntitiesToCreate += 1;
          attributesAdded += countRawAttributes(node.attributes);
          sourcesAdded += node.sources.size();
        };
      };
    };

    // ── Process interpretation entities ──────────────────────────────────────
    for (node in interpEntityNodes.values()) {
      let parentName = switch (node.parentName) {
        case (null) { "" };
        case (?pn) { pn };
      };
      let parentFullPath = switch (simpleToFullPath.get(parentName)) {
        case (?fp) { fp };
        case (null) { parentName };
      };
      let fullPath = buildFullPath(?parentFullPath, node.name);
      let parentId = switch (nameToId.get(parentFullPath)) {
        case (null) { "" };
        case (?pid) { pid };
      };
      let foundId = findChildIndex(interpTokenIndex, parentId, node.name);
      let foundIt = switch (foundId) {
        case (?id) { interpretationTokenMap.get(id) };
        case (null) { null };
      };
      switch (foundId) {
        case (?existingId) {
          noteMatchedExistingNode(existingId, publishedGraphId, matchedExistingNodes);
          nameToId.add(node.name, existingId);
          nameToId.add(fullPath, existingId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, existingId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          switch (publishedGraphId) {
            case (?pid) {
              let belongs = belongsToPublishedGraph(existingId, pid);
              if (belongs) {
                let existingAttrs = switch (foundIt) { case (?it) { it.customAttributes }; case (null) { [] } };
                let existingSrcs = switch (foundIt) { case (?it) { it.sources }; case (null) { [] } };
                let hasSrcChanges = hasSourceChanges(existingSrcs, node.sources);
                let hasChanges = hasActualChanges(existingAttrs, node.attributes) or hasSrcChanges;
                if (hasChanges) {
                  let changes = computeAttributeChanges(existingAttrs, node.attributes);
                  let srcChanges = if (hasSrcChanges) { computeNewSources(existingSrcs, node.sources) } else { [] };
                  nodeOps.add({
                    nodeType = "interpEntity";
                    localName = node.name;
                    backendId = ?existingId;
                    parentName = node.parentName;
                    action = #update(changes);
                    attributes = node.attributes;
                    sourceChanges = srcChanges;
                  });
                  nodesToUpdate += 1;
                  attributesAdded += countNewAttributes(existingAttrs, node.attributes);
                  sourcesAdded += countNewSources(existingSrcs, node.sources);
                };
              } else {
                nodeOps.add({
                  nodeType = "interpEntity";
                  localName = node.name;
                  backendId = null;
                  parentName = node.parentName;
                  action = #create;
                   attributes = node.attributes;
                   sourceChanges = node.sources;
                });
                nodesToCreate += 1;
                attributesAdded += countRawAttributes(node.attributes);
                sourcesAdded += node.sources.size();
              };
            };
            case (null) {
              nodeOps.add({
                nodeType = "interpEntity";
                localName = node.name;
                backendId = ?existingId;
                parentName = node.parentName;
                action = #create;
                 attributes = node.attributes;
                 sourceChanges = node.sources;
              });
              nodesToCreate += 1;
              attributesAdded += countRawAttributes(node.attributes);
              sourcesAdded += node.sources.size();
            };
          };
        };
        case (null) {
          let placeholderId = "preview-" # node.name;
          nameToId.add(node.name, placeholderId);
          nameToId.add(fullPath, placeholderId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, placeholderId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          nodeOps.add({
            nodeType = "interpEntity";
            localName = node.name;
            backendId = null;
            parentName = node.parentName;
            action = #create;
             attributes = node.attributes;
             sourceChanges = node.sources;
          });
          nodesToCreate += 1;
          interpEntitiesToCreate += 1;
          attributesAdded += countRawAttributes(node.attributes);
          sourcesAdded += node.sources.size();
        };
      };
    };

    // ── Process edges with scope-aware target resolution ─────────────────────
    for (edge in input.edges.values()) {
      let sourceId = switch (nameToId.get(edge.sourceName)) {
        case (null) { "" };
        case (?id) { id };
      };
      let sourceFullPath = switch (simpleToFullPath.get(edge.sourceName)) {
        case (?fp) { fp };
        case (null) { edge.sourceName };
      };
      let targetId = switch (resolveEdgeTarget(edge.targetName, sourceFullPath, nameToId)) {
        case (null) { "" };
        case (?id) { id };
      };
      if (sourceId != "" and targetId != "") {
        let isHierarchyEdge = switch (nodeInputMap.get(edge.targetName)) {
          case (null) { false };
          case (?targetNode) {
            switch (targetNode.parentName) {
              case (null) { false };
              case (?pn) {
                let parentFullPath = switch (simpleToFullPath.get(pn)) {
                  case (?fp) { fp };
                  case (null) { pn };
                };
                parentFullPath == edge.sourceName
              };
            };
          };
        };
        if (not isHierarchyEdge) {
          var existingEdge : ?SourceGraphEdge = null;
          switch (sourceEdges.get(sourceId)) {
            case (null) {};
            case (?edgeList) {
              existingEdge := edgeList.find(func(e : SourceGraphEdge) : Bool { e.target == targetId });
            };
          };
          switch (existingEdge) {
            case (?_existing) {
              switch (publishedGraphId) {
                case (?pid) {
                  let srcBelongs = belongsToPublishedGraph(sourceId, pid);
                  let tgtBelongs = belongsToPublishedGraph(targetId, pid);
                  if (srcBelongs and tgtBelongs) {
                    // Edge already exists in the published graph with same source+target
                    // and edges have no meaningful labels — nothing to update, skip
                  } else {
                    edgeOps.add({
                      sourceName = edge.sourceName;
                      targetName = edge.targetName;
                      sourceId = ?sourceId;
                      targetId = ?targetId;
                      action = #create;
                      labels = [edge.edgeLabel];
                      bidirectional = edge.bidirectional;
                    });
                    edgesToCreate += 1;
                  };
                };
                case (null) {
                  // No published graph → first publish, treat as create
                  edgeOps.add({
                    sourceName = edge.sourceName;
                    targetName = edge.targetName;
                    sourceId = ?sourceId;
                    targetId = ?targetId;
                    action = #create;
                    labels = [edge.edgeLabel];
                    bidirectional = edge.bidirectional;
                  });
                  edgesToCreate += 1;
                };
              };
            };
            case (null) {
              edgeOps.add({
                sourceName = edge.sourceName;
                targetName = edge.targetName;
                sourceId = ?sourceId;
                targetId = ?targetId;
                action = #create;
                labels = [edge.edgeLabel];
                bidirectional = edge.bidirectional;
              });
              edgesToCreate += 1;
            };
          };
        };
      };
    };

    // ── Compute hierarchy edges ──────────────────────────────────────────────
    hierarchyEdgesToCreate := nodesToCreate - curationsToCreate;

    let baseExtensionIndex = switch (publishedGraphId) {
      case (?pid) { computeBaseExtensionIndex(pid, matchedExistingNodes) };
      case (null) { null };
    };

    // ── Early exit check ─────────────────────────────────────────────────────
    if (nodesToCreate == 0 and edgesToCreate == 0) {
      return {
        nodeOperations = [];
        edgeOperations = [];
        summary = {
          nodesToCreate = 0;
          nodesToUpdate = 0;
          edgesToCreate = 0;
          edgesToUpdate = 0;
          hierarchyEdgesToCreate = 0;
          attributesAdded = 0;
          sourcesAdded = 0;
        };
        buzzCost = 0;
        targetPublishedGraphId = publishedGraphId;
        baseExtensionIndex;
      };
    };

    // ── Compute Buzz cost ────────────────────────────────────────────────────
    let buzzCost : Int = curationsToCreate * 10
      + swarmsToCreate * 20
      + locationsToCreate * 30
      + lawEntitiesToCreate * 40
      + interpEntitiesToCreate * 50
      + edgesToCreate * 1;

    {
      nodeOperations = nodeOps.toArray();
      edgeOperations = edgeOps.toArray();
      summary = {
        nodesToCreate;
        nodesToUpdate;
        edgesToCreate;
        edgesToUpdate;
        hierarchyEdgesToCreate;
        attributesAdded;
        sourcesAdded;
      };
      buzzCost;
      targetPublishedGraphId = publishedGraphId;
      baseExtensionIndex;
    };
  };

  // ─── previewPublishSourceGraph: Read-only preview ────────────────────────────

  public shared ({ caller }) func previewPublishSourceGraph(
    input : PublishSourceGraphInput,
    existingMappings : [(Text, NodeId)]
  ) : async PublishPreviewResult {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only users can preview publish");
    };
    previewLogic(caller, input, existingMappings);
  };

  // Normalize a publication/extension comment to a single line (max 200 chars).
  func normalizePublishComment(raw : Text) : Text {
    var buffer = "";
    for (c in raw.chars()) {
      if (c == '\n' or c == '\r' or c == '\t') {
        buffer #= " ";
      } else {
        buffer #= c.toText();
      };
    };
    let trimmed = buffer.trim(#char ' ');
    if (trimmed.size() > 200) {
      var clipped = "";
      var count = 0;
      for (c in trimmed.chars()) {
        if (count < 200) {
          clipped #= c.toText();
          count += 1;
        };
      };
      clipped
    } else {
      trimmed
    }
  };

  // ─── commitPublishSourceGraph: Atomic commit with rollback ───────────────────

  func commitPublishLogic(
    caller : Principal,
    input : PublishSourceGraphInput,
    existingMappings : [(Text, NodeId)],
    comment : Text
  ) : PublishCommitResult {
    let publishComment = normalizePublishComment(comment);
    if (input.nodes.size() == 0) {
      return #error({ message = "Empty graph"; failedAt = null });
    };

    // Validate node types
    for (node in input.nodes.values()) {
      if (node.nodeType != "curation" and node.nodeType != "swarm" and
          node.nodeType != "location" and node.nodeType != "lawEntity" and
          node.nodeType != "interpEntity") {
        return #error({ message = "Invalid node type: " # node.nodeType; failedAt = null });
      };
    };

    // Staging buffers
    let stagingCurations = Map.empty<NodeId, Curation>();
    let stagingSwarms = Map.empty<NodeId, Swarm>();
    let stagingLocations = Map.empty<NodeId, Location>();
    let stagingLawTokens = Map.empty<NodeId, LawToken>();
    let stagingInterpTokens = Map.empty<NodeId, InterpretationToken>();
    let stagingEdges = Map.empty<NodeId, List.List<SourceGraphEdge>>();

    // Track node mappings for result
    let nodeMappings = List.empty<(Text, NodeId)>();

    // Build name -> NodeId from existingMappings + build as we go
    let nameToId = Map.empty<Text, NodeId>();
    for ((name, id) in existingMappings.values()) {
      nameToId.add(name, id);
    };

    // Track simple name -> full path for scope-aware edge resolution
    let simpleToFullPath = Map.empty<Text, Text>();

    // Per-call lookup indexes for existing nodes (kept in sync with staging).
    let curationIndex = buildCurationNameIndex();
    let swarmIndex = buildSwarmIndex();
    let locationIndex = buildLocationIndex();
    let lawTokenIndex = buildLawTokenIndex();
    let interpTokenIndex = buildInterpTokenIndex();
    let matchedExistingNodes = Set.empty<NodeId>();

    // ── Early extension detection (before node processing) ──────────────────────
    var earlyPublishedId : ?Text = null;
    label extDetect for (node in input.nodes.filter(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "curation" }).values()) {
      switch (curationIndex.get(node.name)) {
        case (?cid) {
          switch (curationToPublishedGraphId.get(cid)) {
            case (?pid) {
              earlyPublishedId := ?pid;
              break extDetect;
            };
            case (null) {};
          };
        };
        case (null) {};
      };
    };

    // Tracking counters for accurate delta counting
    var nodesToCreate : Nat = 0;
    var nodesToUpdate : Nat = 0;
    var edgesToCreate : Nat = 0;
    var edgesToUpdate : Nat = 0;
    var attributesAdded : Nat = 0;
    var sourcesAdded : Nat = 0;
    var hierarchyEdgesCreated : Nat = 0;
    var curationsToCreate : Nat = 0;
    var swarmsToCreate : Nat = 0;
    var locationsToCreate : Nat = 0;
    var lawEntitiesToCreate : Nat = 0;
      var interpEntitiesToCreate : Nat = 0;
      let tempContribs = Map.empty<NodeId, NodeContribution>();
      var extIndex : Nat = 0;
      switch (earlyPublishedId) {
        case (?pid) {
          switch (publishedSourceGraphs.get(pid)) {
            case (?meta) { extIndex := meta.extensionLog.size() };
            case (null) {};
          };
        };
        case (null) {};
      };
      let extPrefix = switch (earlyPublishedId) {
        case (?_) { "e" # extIndex.toText() # ":" };
        case (null) { "c" };
      };
      var contribCounter = switch (earlyPublishedId) {
        case (?pid) {
          switch (graphContributionList.get(pid)) {
            case (?existing) { existing.size() };
            case (null) { 0 };
          };
        };
        case (null) { 0 };
      };
      let tempContribEntries = List.empty<ContributionEntry>();
      func recordContrib(nodeId : NodeId, buzzCost : Int, description : Text) {
        let contribId = extPrefix # debug_show(contribCounter);
        contribCounter += 1;
        tempContribs.add(nodeId, { payers = List.singleton<(Principal, Int)>((caller, buzzCost)) });
        tempContribEntries.add({ id = contribId; nodeId; payer = caller; buzzAmount = buzzCost; description });
      };


    // Build node input lookup
    let nodeInputMap = Map.empty<Text, SourceGraphNodeInput>();
    for (node in input.nodes.values()) {
      let mapKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
      nodeInputMap.add(mapKey, node);
      nodeInputMap.add(node.name, node);
    };

    let curationNodes = input.nodes.filter(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "curation" });
    let swarmNodes = input.nodes.filter(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "swarm" });
    let locationNodes = input.nodes.filter(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "location" });
    let lawEntityNodes = input.nodes.filter(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "lawEntity" });
    let interpEntityNodes = input.nodes.filter(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "interpEntity" });

    // Process curations
    for (node in curationNodes.values()) {
      let fullPath = buildFullPath(null, node.name);
      let foundId = curationIndex.get(node.name);
      let foundCuration = switch (foundId) {
        case (?id) {
          switch (stagingCurations.get(id)) {
            case (?c) { ?c };
            case (null) { curationMap.get(id) };
          };
        };
        case (null) { null };
      };
      switch (foundId) {
        case (?existingId) {
          noteMatchedExistingNode(existingId, earlyPublishedId, matchedExistingNodes);
          // Update existing: merge attributes
          let curationExistingAttrs = switch (foundCuration) { case (?c) { c.customAttributes }; case (null) { [] } };
          let mergedAttrs = switch (foundCuration) {
            case (?c) { mergeWeightedAttributes(c.customAttributes, node.attributes) };
            case (null) { attributesToWeighted(node.attributes) };
          };
          let curationExistingSources = switch (foundCuration) { case (?c) { c.sources }; case (null) { [] } };
          let updatedCuration = switch (foundCuration) {
            case (?c) { { c with customAttributes = mergedAttrs; sources = mergeSources(c.sources, node.sources) } };
            case (null) {
              return #error({ message = "Curation disappeared during staging"; failedAt = ?{ nodeType = "curation"; name = node.name } });
            };
          };
          stagingCurations.add(existingId, updatedCuration);
          nameToId.add(node.name, existingId);
          nameToId.add(fullPath, existingId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, existingId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          let mappingKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
          nodeMappings.add((mappingKey, existingId));
          switch (earlyPublishedId) {
            case (?pid) {
              if (belongsToPublishedGraph(existingId, pid)) {
                nodesToUpdate += 1;
                let newCurationAttrs = countNewAttributes(curationExistingAttrs, node.attributes);
                let newCurationSrcs = countNewSources(curationExistingSources, node.sources);
                attributesAdded += newCurationAttrs;
                sourcesAdded += newCurationSrcs;
              } else {
                nodesToCreate += 1;
                let curationAttrCount = countRawAttributes(node.attributes);
                let curationSrcCount = node.sources.size();
                recordContrib(existingId, 10, "Created curation '" # node.name # "'");
                attributesAdded += curationAttrCount;
                sourcesAdded += curationSrcCount;
              };
            };
            case (null) {
              nodesToCreate += 1;
              let curationAttrCount2 = countRawAttributes(node.attributes);
              let curationSrcCount2 = node.sources.size();
              recordContrib(existingId, 10, "Created curation '" # node.name # "'");
              attributesAdded += curationAttrCount2;
              sourcesAdded += curationSrcCount2;
            };
          };
        };
        case (null) {
          // Create new
          let newId = generateId("curation", node.name, caller);
          let newCuration : Curation = {
            id = newId;
            name = node.name;
            creator = caller;
            customAttributes = attributesToWeighted(node.attributes);
            sources = node.sources;
            timestamps = { createdAt = Time.now(); };
          };
          stagingCurations.add(newId, newCuration);
          curationIndex.add(node.name, newId);
          nameToId.add(node.name, newId);
          nameToId.add(fullPath, newId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, newId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          let mappingKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
          nodeMappings.add((mappingKey, newId));
          nodesToCreate += 1;
          curationsToCreate += 1;
          let newCurationAttrCount = countRawAttributes(node.attributes);
          let newCurationSrcCount = node.sources.size();
          recordContrib(newId, 10, "Created curation '" # node.name # "'");
          attributesAdded += newCurationAttrCount;
          sourcesAdded += newCurationSrcCount;
        };
      };
    };

    // Process swarms
    for (node in swarmNodes.values()) {
       let parentName = switch (node.parentName) {
        case (null) {
          return #error({ message = "Missing parent for swarm: " # node.name; failedAt = ?{ nodeType = "swarm"; name = node.name } });
        };
        case (?pn) { pn };
      };
      let parentFullPath = switch (parentPathFromId(node.id)) {
        case (?pp) { pp };
        case (null) {
          switch (simpleToFullPath.get(parentName)) {
            case (?fp) { fp };
            case (null) { parentName };
          };
        };
      };
      let fullPath = buildFullPath(?parentFullPath, node.name);
      let parentCurationId = switch (nameToId.get(parentFullPath)) {
        case (null) {
          return #error({ message = "Cannot resolve parent for swarm: " # node.name; failedAt = ?{ nodeType = "swarm"; name = node.name } });
        };
        case (?pid) { pid };
      };

      let foundId = findChildIndex(swarmIndex, parentCurationId, node.name);
      let foundSwarm = switch (foundId) {
        case (?id) {
          switch (stagingSwarms.get(id)) {
            case (?s) { ?s };
            case (null) { swarmMap.get(id) };
          };
        };
        case (null) { null };
      };

      switch (foundId) {
        case (?existingId) {
          noteMatchedExistingNode(existingId, earlyPublishedId, matchedExistingNodes);
          let swarmExistingAttrs = switch (foundSwarm) { case (?s) { s.customAttributes }; case (null) { [] } };
          let swarmExistingSources = switch (foundSwarm) { case (?s) { s.sources }; case (null) { [] } };
          let swarmChanged = hasActualChanges(swarmExistingAttrs, node.attributes) or hasSourceChanges(swarmExistingSources, node.sources);
          if (swarmChanged) {
            let mergedAttrs = switch (foundSwarm) {
              case (?s) { mergeWeightedAttributes(s.customAttributes, node.attributes) };
              case (null) { attributesToWeighted(node.attributes) };
            };
            let updatedSwarm = switch (foundSwarm) {
              case (?s) { { s with customAttributes = mergedAttrs; sources = mergeSources(s.sources, node.sources) } };
              case (null) {
                return #error({ message = "Swarm disappeared during staging"; failedAt = ?{ nodeType = "swarm"; name = node.name } });
              };
            };
            stagingSwarms.add(existingId, updatedSwarm);
          };
          nameToId.add(node.name, existingId);
          nameToId.add(fullPath, existingId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, existingId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          let mappingKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
          nodeMappings.add((mappingKey, existingId));
          switch (earlyPublishedId) {
            case (?pid) {
              if (belongsToPublishedGraph(existingId, pid)) {
                nodesToUpdate += 1;
                if (swarmChanged) {
                  attributesAdded += countNewAttributes(swarmExistingAttrs, node.attributes);
                  sourcesAdded += countNewSources(swarmExistingSources, node.sources);
                };
              } else {
                nodesToCreate += 1;
                let swarmAttrCount = countRawAttributes(node.attributes);
                let swarmSrcCount = node.sources.size();
                recordContrib(existingId, 20, "Created swarm '" # node.name # "'");
                attributesAdded += swarmAttrCount;
                sourcesAdded += swarmSrcCount;
              };
            };
            case (null) {
              nodesToCreate += 1;
              let swarmAttrCount2 = countRawAttributes(node.attributes);
              let swarmSrcCount2 = node.sources.size();
              recordContrib(existingId, 20, "Created swarm '" # node.name # "'");
              attributesAdded += swarmAttrCount2;
              sourcesAdded += swarmSrcCount2;
            };
          };
        };
        case (null) {
          let newId = fullPath;
          let newSwarm : Swarm = {

            id = newId;
            name = node.name;
            tags = node.tags;
            parentCurationId;
            creator = caller;
            customAttributes = attributesToWeighted(node.attributes);
            sources = node.sources;
            timestamps = { createdAt = Time.now(); };
            forkSource = null;
            forkPrincipal = null;
          };
          stagingSwarms.add(newId, newSwarm);
          addChildIndex(swarmIndex, parentCurationId, node.name, newId);
          nameToId.add(node.name, newId);
          nameToId.add(fullPath, newId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, newId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          let mappingKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
          nodeMappings.add((mappingKey, newId));
          nodesToCreate += 1;
          swarmsToCreate += 1;
          let newSwarmAttrCount = countRawAttributes(node.attributes);
          let newSwarmSrcCount = node.sources.size();
          recordContrib(newId, 20, "Created swarm '" # node.name # "'");
          attributesAdded += newSwarmAttrCount;
          sourcesAdded += newSwarmSrcCount;
        };
      };
    };

    // Process locations
    for (node in locationNodes.values()) {
      let parentName = switch (node.parentName) {
        case (null) {
          return #error({ message = "Missing parent for location: " # node.name; failedAt = ?{ nodeType = "location"; name = node.name } });
        };
        case (?pn) { pn };
      };
      let parentFullPath = switch (parentPathFromId(node.id)) {
        case (?pp) { pp };
        case (null) {
          switch (simpleToFullPath.get(parentName)) {
            case (?fp) { fp };
            case (null) { parentName };
          };
        };
      };
      let fullPath = buildFullPath(?parentFullPath, node.name);
      let parentSwarmId = switch (nameToId.get(parentFullPath)) {
        case (null) {
          return #error({ message = "Cannot resolve parent for location: " # node.name; failedAt = ?{ nodeType = "location"; name = node.name } });
        };
        case (?pid) { pid };
      };

      let foundId = findChildIndex(locationIndex, parentSwarmId, node.name);
      let foundLocation = switch (foundId) {
        case (?id) {
          switch (stagingLocations.get(id)) {
            case (?l) { ?l };
            case (null) { locationMap.get(id) };
          };
        };
        case (null) { null };
      };

      switch (foundId) {
        case (?existingId) {
          noteMatchedExistingNode(existingId, earlyPublishedId, matchedExistingNodes);
          let locExistingAttrs = switch (foundLocation) { case (?l) { l.customAttributes }; case (null) { [] } };
          let locExistingSources = switch (foundLocation) { case (?l) { l.sources }; case (null) { [] } };
          let locChanged = hasActualChanges(locExistingAttrs, node.attributes) or hasSourceChanges(locExistingSources, node.sources);
          if (locChanged) {
            let mergedAttrs = switch (foundLocation) {
              case (?l) { mergeWeightedAttributes(l.customAttributes, node.attributes) };
              case (null) { attributesToWeighted(node.attributes) };
            };
            let updatedLocation = switch (foundLocation) {
              case (?l) { { l with customAttributes = mergedAttrs; sources = mergeSources(l.sources, node.sources) } };
              case (null) {
                return #error({ message = "Location disappeared during staging"; failedAt = ?{ nodeType = "location"; name = node.name } });
              };
            };
            stagingLocations.add(existingId, updatedLocation);
          };
          nameToId.add(node.name, existingId);
          nameToId.add(fullPath, existingId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, existingId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          let mappingKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
          nodeMappings.add((mappingKey, existingId));
          switch (earlyPublishedId) {
            case (?pid) {
              if (belongsToPublishedGraph(existingId, pid)) {
                nodesToUpdate += 1;
                if (locChanged) {
                  attributesAdded += countNewAttributes(locExistingAttrs, node.attributes);
                  sourcesAdded += countNewSources(locExistingSources, node.sources);
                };
              } else {
                nodesToCreate += 1;
                let locAttrCount = countRawAttributes(node.attributes);
                let locSrcCount = node.sources.size();
                recordContrib(existingId, 30, "Created location '" # node.name # "'");
                attributesAdded += locAttrCount;
                sourcesAdded += locSrcCount;
              };
            };
            case (null) {
              nodesToCreate += 1;
              let locAttrCount2 = countRawAttributes(node.attributes);
              let locSrcCount2 = node.sources.size();
              recordContrib(existingId, 30, "Created location '" # node.name # "'");
              attributesAdded += locAttrCount2;
              sourcesAdded += locSrcCount2;
            };
          };
        };
        case (null) {
          let newId = fullPath;
          let newLocation : Location = {
            id = newId;
            title = node.name;
            customAttributes = attributesToWeighted(node.attributes);
            sources = node.sources;
            parentSwarmId;
            creator = caller;
            timestamps = { createdAt = Time.now(); };
          };
          stagingLocations.add(newId, newLocation);
          addChildIndex(locationIndex, parentSwarmId, node.name, newId);
          nameToId.add(node.name, newId);
          nameToId.add(fullPath, newId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, newId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          let mappingKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
          nodeMappings.add((mappingKey, newId));
          nodesToCreate += 1;
          locationsToCreate += 1;
          let newLocAttrCount = countRawAttributes(node.attributes);
          let newLocSrcCount = node.sources.size();
          recordContrib(newId, 30, "Created location '" # node.name # "'");
          attributesAdded += newLocAttrCount;
          sourcesAdded += newLocSrcCount;
        };
      };
    };

    // Process law entities
    for (node in lawEntityNodes.values()) {
      let parentName = switch (node.parentName) {
        case (null) {
          return #error({ message = "Missing parent for lawEntity: " # node.name; failedAt = ?{ nodeType = "lawEntity"; name = node.name } });
        };
        case (?pn) { pn };
      };
      let parentFullPath = switch (parentPathFromId(node.id)) {
        case (?pp) { pp };
        case (null) {
          switch (simpleToFullPath.get(parentName)) {
            case (?fp) { fp };
            case (null) { parentName };
          };
        };
      };
      let fullPath = buildFullPath(?parentFullPath, node.name);
      let parentLocationId = switch (nameToId.get(parentFullPath)) {
        case (null) {
          return #error({ message = "Cannot resolve parent for lawEntity: " # node.name; failedAt = ?{ nodeType = "lawEntity"; name = node.name } });
        };
        case (?pid) { pid };
      };

      let foundId = findChildIndex(lawTokenIndex, parentLocationId, node.name);
      let foundLawToken = switch (foundId) {
        case (?id) {
          switch (stagingLawTokens.get(id)) {
            case (?lt) { ?lt };
            case (null) { lawTokenMap.get(id) };
          };
        };
        case (null) { null };
      };

      switch (foundId) {
        case (?existingId) {
          noteMatchedExistingNode(existingId, earlyPublishedId, matchedExistingNodes);
          let ltExistingAttrs = switch (foundLawToken) { case (?lt) { lt.customAttributes }; case (null) { [] } };
          let ltExistingSources = switch (foundLawToken) { case (?lt) { lt.sources }; case (null) { [] } };
          let ltChanged = hasActualChanges(ltExistingAttrs, node.attributes) or hasSourceChanges(ltExistingSources, node.sources);
          if (ltChanged) {
            let mergedAttrs = switch (foundLawToken) {
              case (?lt) { mergeWeightedAttributes(lt.customAttributes, node.attributes) };
              case (null) { attributesToWeighted(node.attributes) };
            };
            let updatedLt = switch (foundLawToken) {
              case (?lt) { { lt with customAttributes = mergedAttrs; sources = mergeSources(lt.sources, node.sources) } };
              case (null) {
                return #error({ message = "LawToken disappeared during staging"; failedAt = ?{ nodeType = "lawEntity"; name = node.name } });
              };
            };
            stagingLawTokens.add(existingId, updatedLt);
          };
          nameToId.add(node.name, existingId);
          nameToId.add(fullPath, existingId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, existingId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          let mappingKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
          nodeMappings.add((mappingKey, existingId));
          switch (earlyPublishedId) {
            case (?pid) {
              if (belongsToPublishedGraph(existingId, pid)) {
                nodesToUpdate += 1;
                if (ltChanged) {
                  attributesAdded += countNewAttributes(ltExistingAttrs, node.attributes);
                  sourcesAdded += countNewSources(ltExistingSources, node.sources);
                };
              } else {
                nodesToCreate += 1;
                let ltAttrCount = countRawAttributes(node.attributes);
                let ltSrcCount = node.sources.size();
                recordContrib(existingId, 40, "Created law entity '" # node.name # "'");
                attributesAdded += ltAttrCount;
                sourcesAdded += ltSrcCount;
              };
            };
            case (null) {
              nodesToCreate += 1;
              let ltAttrCount2 = countRawAttributes(node.attributes);
              let ltSrcCount2 = node.sources.size();
              recordContrib(existingId, 40, "Created law entity '" # node.name # "'");
              attributesAdded += ltAttrCount2;
              sourcesAdded += ltSrcCount2;
            };
          };
        };
        case (null) {
          let newId = fullPath;
          let newLawToken : LawToken = {
            id = newId;
            tokenLabel = node.name;
            parentLocationId;
            creator = caller;
            customAttributes = attributesToWeighted(node.attributes);
            sources = node.sources;
            timestamps = { createdAt = Time.now(); };
          };
          stagingLawTokens.add(newId, newLawToken);
          addChildIndex(lawTokenIndex, parentLocationId, node.name, newId);
          nameToId.add(node.name, newId);
          nameToId.add(fullPath, newId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, newId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          let mappingKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
          nodeMappings.add((mappingKey, newId));
          nodesToCreate += 1;
          lawEntitiesToCreate += 1;
          let newLtAttrCount = countRawAttributes(node.attributes);
          let newLtSrcCount = node.sources.size();
          recordContrib(newId, 40, "Created law entity '" # node.name # "'");
          attributesAdded += newLtAttrCount;
          sourcesAdded += newLtSrcCount;
        };
      };
    };

    // Process interpretation entities
    for (node in interpEntityNodes.values()) {
      let parentName = switch (node.parentName) {
        case (null) {
          return #error({ message = "Missing parent for interpEntity: " # node.name; failedAt = ?{ nodeType = "interpEntity"; name = node.name } });
        };
        case (?pn) { pn };
      };
      let parentFullPath = switch (parentPathFromId(node.id)) {
        case (?pp) { pp };
        case (null) {
          switch (simpleToFullPath.get(parentName)) {
            case (?fp) { fp };
            case (null) { parentName };
          };
        };
      };
      let fullPath = buildFullPath(?parentFullPath, node.name);
      let parentLawTokenId = switch (nameToId.get(parentFullPath)) {
        case (null) {
          return #error({ message = "Cannot resolve parent for interpEntity: " # node.name; failedAt = ?{ nodeType = "interpEntity"; name = node.name } });
        };
        case (?pid) { pid };
      };
      let newContent = switch (node.content) { case (?c) { c }; case (null) { "" } };

      let foundId = findChildIndex(interpTokenIndex, parentLawTokenId, node.name);
      let foundIt = switch (foundId) {
        case (?id) {
          switch (stagingInterpTokens.get(id)) {
            case (?it) { ?it };
            case (null) { interpretationTokenMap.get(id) };
          };
        };
        case (null) { null };
      };

      switch (foundId) {
        case (?existingId) {
          noteMatchedExistingNode(existingId, earlyPublishedId, matchedExistingNodes);
          let itExistingAttrs = switch (foundIt) { case (?it) { it.customAttributes }; case (null) { [] } };
          let itExistingSources = switch (foundIt) { case (?it) { it.sources }; case (null) { [] } };
          let contentChanged = switch (foundIt) {
            case (?it) {
              if (it.contentVersions.size() == 0) { true } else {
                it.contentVersions[it.contentVersions.size() - 1].content != newContent
              }
            };
            case (null) { true };
          };
          let itChanged = hasActualChanges(itExistingAttrs, node.attributes) or hasSourceChanges(itExistingSources, node.sources) or contentChanged;
          if (itChanged) {
            let mergedAttrs = switch (foundIt) {
              case (?it) { mergeWeightedAttributes(it.customAttributes, node.attributes) };
              case (null) { attributesToWeighted(node.attributes) };
            };
            let newVersions = switch (foundIt) {
              case (?it) {
                if (contentChanged) {
                  appendContentVersion(it.contentVersions, newContent, caller)
                } else {
                  it.contentVersions
                }
              };
              case (null) { [{ content = newContent; contributor = caller; timestamp = Time.now() }] };
            };
            let updatedIt = switch (foundIt) {
              case (?it) { { it with customAttributes = mergedAttrs; contentVersions = newVersions; sources = mergeSources(it.sources, node.sources) } };
              case (null) {
                return #error({ message = "InterpToken disappeared during staging"; failedAt = ?{ nodeType = "interpEntity"; name = node.name } });
              };
            };
            stagingInterpTokens.add(existingId, updatedIt);
          };
          nameToId.add(node.name, existingId);
          nameToId.add(fullPath, existingId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, existingId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          let mappingKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
          nodeMappings.add((mappingKey, existingId));
          switch (earlyPublishedId) {
            case (?pid) {
              if (belongsToPublishedGraph(existingId, pid)) {
                nodesToUpdate += 1;
                if (itChanged) {
                  attributesAdded += countNewAttributes(itExistingAttrs, node.attributes);
                  sourcesAdded += countNewSources(itExistingSources, node.sources);
                };
              } else {
                nodesToCreate += 1;
                let itAttrCount = countRawAttributes(node.attributes);
                let itSrcCount = node.sources.size();
                recordContrib(existingId, 50, "Created interpretation '" # node.name # "'");
                attributesAdded += itAttrCount;
                sourcesAdded += itSrcCount;
              };
            };
            case (null) {
              nodesToCreate += 1;
              let itAttrCount2 = countRawAttributes(node.attributes);
              let itSrcCount2 = node.sources.size();
              recordContrib(existingId, 50, "Created interpretation '" # node.name # "'");
              attributesAdded += itAttrCount2;
              sourcesAdded += itSrcCount2;
            };
          };
        };
        case (null) {
          let newId = fullPath;
          let newIt : InterpretationToken = {
            id = newId;
            title = node.name;
            contentVersions = [{ content = newContent; contributor = caller; timestamp = Time.now() }];
            parentLawTokenId;
            customAttributes = attributesToWeighted(node.attributes);
            sources = node.sources;
            creator = caller;
            timestamps = { createdAt = Time.now(); };
          };
          stagingInterpTokens.add(newId, newIt);
          addChildIndex(interpTokenIndex, parentLawTokenId, node.name, newId);
          nameToId.add(node.name, newId);
          nameToId.add(fullPath, newId);
          simpleToFullPath.add(node.name, fullPath);
          switch (node.id) {
            case (?id) {
              nameToId.add(id, newId);
              simpleToFullPath.add(id, fullPath);
            };
            case (null) {};
          };
          nodeInputMap.add(fullPath, node);
          let mappingKey = switch (node.id) { case (?id) { id }; case (null) { node.name } };
          nodeMappings.add((mappingKey, newId));
          nodesToCreate += 1;
          interpEntitiesToCreate += 1;
          let newItAttrCount = countRawAttributes(node.attributes);
          let newItSrcCount = node.sources.size();
          recordContrib(newId, 50, "Created interpretation '" # node.name # "'");
          attributesAdded += newItAttrCount;
          sourcesAdded += newItSrcCount;
        };
      };
    };

    // Process source graph edges with scope-aware target resolution
    let tempEdgeCosts = Map.empty<NodeId, (Int, Text)>();
    for (edge in input.edges.values()) {
      let sourceId = switch (nameToId.get(edge.sourceName)) {
        case (null) { "" };
        case (?id) { id };
      };
      // Scope-aware target resolution
      let sourceFullPath = switch (simpleToFullPath.get(edge.sourceName)) {
        case (?fp) { fp };
        case (null) { edge.sourceName };
      };
      let targetId = switch (resolveEdgeTarget(edge.targetName, sourceFullPath, nameToId)) {
        case (null) { "" };
        case (?id) { id };
      };
      if (sourceId != "" and targetId != "") {
        let isHierarchyEdge = switch (nodeInputMap.get(edge.targetName)) {
          case (null) { false };
          case (?targetNode) {
            switch (targetNode.parentName) {
              case (null) { false };
              case (?pn) {
                let parentFullPath = switch (parentPathFromId(targetNode.id)) {
                  case (?pp) { pp };
                  case (null) { pn };
                };
                parentFullPath == edge.sourceName
              };
            };
          };
        };
        if (not isHierarchyEdge) {
          let directionality : Directionality = if (edge.bidirectional) { #bidirectional } else { #unidirectional };
          // Check if edge already exists
          var existingEdge : ?SourceGraphEdge = null;
          switch (sourceEdges.get(sourceId)) {
            case (null) {};
            case (?edgeList) {
              existingEdge := edgeList.find(func(e : SourceGraphEdge) : Bool { e.target == targetId });
            };
          };
          switch (existingEdge) {
            case (?existing) {
              // Merge labels
              let mergedLabels = mergeEdgeLabels(existing.weightedLabels, [edge.edgeLabel]);
              let updatedEdge : SourceGraphEdge = { existing with weightedLabels = mergedLabels };
              // Remove old, add updated to staging
              let edgeList = switch (stagingEdges.get(sourceId)) {
                case (null) {
                  // Copy from real map
                  switch (sourceEdges.get(sourceId)) {
                    case (null) { List.empty<SourceGraphEdge>() };
                    case (?l) { l.clone() };
                  };
                };
                case (?l) { l };
              };
              // Update the matching edge in place
              edgeList.mapInPlace(func(e : SourceGraphEdge) : SourceGraphEdge {
                if (e.target == targetId) { updatedEdge } else { e }
              });
              stagingEdges.add(sourceId, edgeList);
              // Track: existing edge belonging to published graph = update, else create
              switch (earlyPublishedId) {
                case (?pid) {
                  if (belongsToPublishedGraph(sourceId, pid) and belongsToPublishedGraph(targetId, pid)) {
                    edgesToUpdate += 1;
                  } else {
                    edgesToCreate += 1;
                    let ex0 = switch (tempEdgeCosts.get(sourceId)) { case (null) { (0, edge.sourceName) }; case (?pair) { pair }; };
                    tempEdgeCosts.add(sourceId, (ex0.0 + 1, ex0.1));
                  };
                };
                case (null) {
                  edgesToCreate += 1;
                  let ex1 = switch (tempEdgeCosts.get(sourceId)) { case (null) { (0, edge.sourceName) }; case (?pair) { pair }; };
                  tempEdgeCosts.add(sourceId, (ex1.0 + 1, ex1.1));
                };
              };
            };
            case (null) {
              // New edge
              let newEdge : SourceGraphEdge = {
                source = sourceId;
                target = targetId;
                weightedLabels = [{ value = edge.edgeLabel; weight = 1 }];
                directionality;
              };
              let edgeList = switch (stagingEdges.get(sourceId)) {
                case (null) {
                  switch (sourceEdges.get(sourceId)) {
                    case (null) { List.empty<SourceGraphEdge>() };
                    case (?l) { l.clone() };
                  };
                };
                case (?l) { l };
              };
              edgeList.add(newEdge);
              stagingEdges.add(sourceId, edgeList);
              edgesToCreate += 1;
              let ex2 = switch (tempEdgeCosts.get(sourceId)) { case (null) { (0, edge.sourceName) }; case (?pair) { pair }; };
              tempEdgeCosts.add(sourceId, (ex2.0 + 1, ex2.1));
            };
          };
        };
      };
    };

    // Merge edge costs into tempContribs
    for ((edgeNodeId, (edgeCost, sourceName)) in tempEdgeCosts.entries()) {
      let contribId = extPrefix # debug_show(contribCounter);
      contribCounter += 1;
      let description = "Added " # debug_show(edgeCost) # " cross-reference" # (if (edgeCost == 1) { "" } else { "s" }) # " from '" # sourceName # "'";
      switch (tempContribs.get(edgeNodeId)) {
        case (null) {
          tempContribs.add(edgeNodeId, { payers = List.singleton<(Principal, Int)>((caller, edgeCost)) });
        };
        case (?existing) {
          existing.payers.add((caller, edgeCost));
          tempContribs.add(edgeNodeId, { payers = existing.payers });
        };
      };
      tempContribEntries.add({ id = contribId; nodeId = edgeNodeId; payer = caller; buzzAmount = edgeCost; description });
    };

    if (nodesToCreate == 0 and edgesToCreate == 0) {
      return #error({ message = "nothing to update"; failedAt = null });
    };

    // ── Compute hierarchy edges ───────────────────────────────────────────
    hierarchyEdgesCreated := nodesToCreate - curationsToCreate;

    // ── Compute and check Buzz cost ───────────────────────────────────────
    let publishCost : Int = curationsToCreate * 10
      + swarmsToCreate * 20
      + locationsToCreate * 30
      + lawEntitiesToCreate * 40
      + interpEntitiesToCreate * 50
      + edgesToCreate * 1;
    let callerBuzzBalance = switch (buzzScores.get(caller)) {
      case (null) { 0 };
      case (?b) { b };
    };
    if (callerBuzzBalance < publishCost) {
      let deficit = publishCost - callerBuzzBalance;
      return #error({
        message = "Insufficient Buzz: need " # (publishCost / 10).toText() # "." # (Int.abs(publishCost % 10)).toText() # " Buzz, have " # (callerBuzzBalance / 10).toText() # "." # (Int.abs(callerBuzzBalance % 10)).toText() # " Buzz (need " # (deficit / 10).toText() # "." # (Int.abs(deficit % 10)).toText() # " more)";
        failedAt = null;
      });
    };
    updateBuzzScore(caller, -publishCost);

    // ── Compute PublishedSourceGraphMeta before committing ──────────────────────
    let buzzTx : BuzzTransaction = {
      amount = publishCost;
      timestamp = Time.now();
      publishedGraphId = "";
    };
    let existingTxs = switch (buzzTransactions.get(caller)) {
      case (null) { List.empty<BuzzTransaction>() };
      case (?list) { list };
    };
    existingTxs.add(buzzTx);
    buzzTransactions.add(caller, existingTxs);

    // Find root curation name (first curation in input)
    let rootCurationName = switch (input.nodes.find(func(n : SourceGraphNodeInput) : Bool { n.nodeType == "curation" })) {
      case (?n) { n.name };
      case (null) { "Unknown" };
    };

    let thePublishedId = switch (earlyPublishedId) {
      case (?pid) {
        // Extension: update existing metadata using accurate delta counts from tracking vars
        switch (publishedSourceGraphs.get(pid)) {
          case (?existingMeta) {
            let extendedByName = switch (userProfiles.get(caller)) {
              case (?profile) { profile.name };
              case (null) { caller.toText() };
            };
            let newEntry : ExtensionEntry = {
              extendedAt = Time.now();
              extendedBy = caller;
              extendedByName;
              addedNodes = nodesToCreate;
              addedEdges = edgesToCreate;
              addedHierarchyEdges = hierarchyEdgesCreated;
              addedAttributes = attributesAdded;
              addedSources = ?sourcesAdded;
              comment = publishComment;
              baseExtensionIndex = switch (earlyPublishedId) {
                case (?pid) { computeBaseExtensionIndex(pid, matchedExistingNodes) };
                case (null) { null };
              };
            };
            let newAuthors = if (existingMeta.authors.find<Text>(func (a) { a == extendedByName }) == null) {
              Array.tabulate(existingMeta.authors.size() + 1, func (i) {
                if (i < existingMeta.authors.size()) { existingMeta.authors[i] } else { extendedByName }
              })
            } else { existingMeta.authors };
            let updatedMeta : PublishedSourceGraphMeta = {
              existingMeta with
              nodeCount = existingMeta.nodeCount + nodesToCreate;
              edgeCount = existingMeta.edgeCount + edgesToCreate + hierarchyEdgesCreated;
              hierarchyEdgeCount = existingMeta.hierarchyEdgeCount + hierarchyEdgesCreated;
              attributeCount = existingMeta.attributeCount + attributesAdded;
              sourcesCount = ?(existingMeta.sourcesCount.get(0) + sourcesAdded);
              extensionLog = existingMeta.extensionLog.concat([newEntry]);
              authors = newAuthors;
            };
            publishedSourceGraphs.add(pid, updatedMeta);
            ignore bumpPublishedGraphRevision(pid);
            let existingMetrics = switch (publishedGraphBuzzMetrics.get(pid)) {
              case (?m) { m };
              case (null) { { cumulativeBuzzSpent = 0; extensionCount = existingMeta.extensionLog.size() } };
            };
            publishedGraphBuzzMetrics.add(pid, {
              cumulativeBuzzSpent = existingMetrics.cumulativeBuzzSpent + publishCost;
              extensionCount = existingMetrics.extensionCount + 1;
            });
          };
          case (null) {};
        };
        pid
      };
      case (null) {
        // First publish: create new metadata
        let newPid = generatePublishedSourceGraphId(caller);
        let creatorName = switch (userProfiles.get(caller)) {
          case (?profile) { profile.name };
          case (null) { caller.toText() };
        };
        let newMeta : PublishedSourceGraphMeta = {
          id = newPid;
          name = rootCurationName;
          creator = caller;
          creatorName;
          publishedAt = Time.now();
          nodeCount = nodesToCreate;
          edgeCount = edgesToCreate + hierarchyEdgesCreated;
          hierarchyEdgeCount = hierarchyEdgesCreated;
          attributeCount = attributesAdded;
          sourcesCount = ?sourcesAdded;
          extensionLog = [];
          artworkDataUrl = null;
          terrainParams = null;
          authors = [creatorName];
          comment = publishComment;
        };
        publishedSourceGraphs.add(newPid, newMeta);
        ignore bumpPublishedGraphRevision(newPid);
        publishedGraphBuzzMetrics.add(newPid, { cumulativeBuzzSpent = publishCost; extensionCount = 0 });
        newPid
      };
    };

    // Tag all staging curations with the publishedSourceGraphId before commit
    for ((id, _curation) in stagingCurations.entries()) {
      curationToPublishedGraphId.add(id, thePublishedId);
    };

    // ── Auto-create group channels for each published swarm (flat A/B naming) ──
    for ((_, curation) in stagingCurations.entries()) {
      for ((_, swarm) in stagingSwarms.entries()) {
        if (swarm.parentCurationId == curation.id) {
          let channelId = "group:" # curation.name # "/" # swarm.name;
          let channelName = curation.name # "/" # swarm.name;
          ensureChatMember(channelId, channelName, false, null, caller);
        };
      };
    };

    // ── All staging succeeded — commit to real maps ──────────────────────────
    for ((id, curation) in stagingCurations.entries()) {
      curationMap.add(id, curation);
    };
    for ((id, swarm) in stagingSwarms.entries()) {
      swarmMap.add(id, swarm);
    };
    for ((id, location) in stagingLocations.entries()) {
      locationMap.add(id, location);
    };
    for ((id, lt) in stagingLawTokens.entries()) {
      lawTokenMap.add(id, lt);
    };
    for ((id, it) in stagingInterpTokens.entries()) {
      interpretationTokenMap.add(id, it);
    };
    for ((id, edgeList) in stagingEdges.entries()) {
      sourceEdges.add(id, edgeList);
    };


    // Commit node contributions
    if (tempContribs.size() > 0) {
      let existingMap = switch (publishedNodeContributions.get(thePublishedId)) {
        case (null) { Map.empty<NodeId, NodeContribution>() };
        case (?m) { m };
      };
      for ((nodeId, contrib) in tempContribs.entries()) {
        switch (existingMap.get(nodeId)) {
          case (null) {
            existingMap.add(nodeId, contrib);
          };
          case (?existing) {
            for ((payer, cost) in contrib.payers.values()) {
              existing.payers.add((payer, cost));
            };
            existingMap.add(nodeId, { payers = existing.payers });
          };
        };
      };
      publishedNodeContributions.add(thePublishedId, existingMap);
    };

    // Commit contribution entries to flat registry (append on extension)
    if (tempContribEntries.size() > 0) {
      let existing = switch (graphContributionList.get(thePublishedId)) {
        case (null) { [] };
        case (?e) { e };
      };
      graphContributionList.add(thePublishedId, existing.concat(tempContribEntries.toArray()));
    };

    #success({
      nodeMappings = nodeMappings.toArray();
      message = "Published successfully";
      publishedSourceGraphId = ?thePublishedId;
      buzzCost = publishCost;
    });
  };

  public shared ({ caller }) func commitPublishSourceGraph(
    input : PublishSourceGraphInput,
    existingMappings : [(Text, NodeId)],
    comment : Text
  ) : async PublishCommitResult {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #error({ message = "Not authorized"; failedAt = null });
    };
    commitPublishLogic(caller, input, existingMappings, comment)
  };

  // ─── Chunked publish staging (large graphs exceeding message size limits) ────

  func cleanupPublishStaging() {
    let now = Time.now();
    let expired = List.empty<Text>();
    for ((id, st) in publishStaging.entries()) {
      if (now - st.createdAt > PUBLISH_STAGING_TTL) { expired.add(id) };
    };
    for (id in expired.values()) { publishStaging.remove(id) };
  };

  func ownedPublishStaging(stagingId : Text, caller : Principal) : ?PublishStaging {
    switch (publishStaging.get(stagingId)) {
      case (null) { null };
      case (?st) {
        if (Principal.equal(st.owner, caller)) { ?st } else { null };
      };
    };
  };

  func requireUserAccess(caller : Principal, action : Text) {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only users can " # action);
    };
  };

  func newNodeOpSize(op : NodeOperation) : Nat {
    var n : Nat = 64 + op.nodeType.size() + op.localName.size();
    switch (op.backendId) { case (?id) { n += 16 + id.size() }; case (null) {} };
    switch (op.parentName) { case (?p) { n += 16 + p.size() }; case (null) {} };
    switch (op.action) {
      case (#create) {};
      case (#update(changes)) {
        for (c in changes.vals()) {
          n += 48 + c.key.size();
          for (wv in c.oldValues.vals()) { n += 24 + wv.value.size() };
          for (v in c.newValues.vals()) { n += 8 + v.size() };
          for (wv in c.newWeightedValues.vals()) { n += 24 + wv.value.size() };
        };
      };
    };
    for ((k, vals) in op.attributes.vals()) {
      n += 16 + k.size();
      for (v in vals.vals()) { n += 8 + v.size() };
    };
    for (s in op.sourceChanges.vals()) { n += 24 + s.name.size() + s.url.size() };
    n;
  };

  func newEdgeOpSize(op : EdgeOperation) : Nat {
    var n : Nat = 64 + op.sourceName.size() + op.targetName.size();
    switch (op.sourceId) { case (?id) { n += 16 + id.size() }; case (null) {} };
    switch (op.targetId) { case (?id) { n += 16 + id.size() }; case (null) {} };
    switch (op.action) {
      case (#create) {};
      case (#update(update)) {
        for (l in update.newLabels.vals()) { n += 8 + l.size() };
      };
    };
    for (l in op.labels.vals()) { n += 8 + l.size() };
    n;
  };

  func newMappingPairSize(pair : (Text, NodeId)) : Nat {
    32 + pair.0.size() + pair.1.size();
  };

  func nodeInputSize(node : SourceGraphNodeInput) : Nat {
    var n : Nat = 64 + node.name.size() + node.nodeType.size();
    switch (node.id) { case (?v) { n += 16 + v.size() }; case (null) {} };
    switch (node.jurisdiction) { case (?v) { n += 16 + v.size() }; case (null) {} };
    switch (node.content) { case (?v) { n += 16 + v.size() }; case (null) {} };
    switch (node.parentName) { case (?v) { n += 16 + v.size() }; case (null) {} };
    for (t in node.tags.vals()) { n += 8 + t.size() };
    for ((k, vals) in node.attributes.vals()) {
      n += 16 + k.size();
      for (v in vals.vals()) { n += 8 + v.size() };
    };
    for (s in node.sources.vals()) { n += 24 + s.name.size() + s.url.size() };
    n;
  };

  func nodeInputBytes(nodes : [SourceGraphNodeInput]) : Nat {
    var total : Nat = 0;
    for (node in nodes.vals()) { total += nodeInputSize(node) };
    total;
  };

  func edgeInputBytes(edges : [SourceGraphEdgeInput]) : Nat {
    var total : Nat = 0;
    for (edge in edges.vals()) {
      total += 64 + edge.sourceName.size() + edge.targetName.size() + edge.edgeLabel.size();
    };
    total;
  };

  func mappingInputBytes(mappings : [(Text, NodeId)]) : Nat {
    var total : Nat = 0;
    for (pair in mappings.vals()) { total += newMappingPairSize(pair) };
    total;
  };

  func takeNodeOpsPage(ops : [NodeOperation], offset : Nat) : StagedNodeOpsPage {
    let out = List.empty<NodeOperation>();
    var i = offset;
    var cost : Nat = 0;
    var keepGoing = true;
    while (i < ops.size() and out.size() < PUBLISH_STAGING_MAX_PAGE_OPS and keepGoing) {
      let op = ops[i];
      let opCost = newNodeOpSize(op);
      if (out.size() > 0 and cost + opCost > PUBLISH_STAGING_PAGE_BUDGET) {
        keepGoing := false;
      } else {
        out.add(op);
        cost += opCost;
        i += 1;
      };
    };
    { ops = out.toArray(); nextOffset = i };
  };

  func takeEdgeOpsPage(ops : [EdgeOperation], offset : Nat) : StagedEdgeOpsPage {
    let out = List.empty<EdgeOperation>();
    var i = offset;
    var cost : Nat = 0;
    var keepGoing = true;
    while (i < ops.size() and out.size() < PUBLISH_STAGING_MAX_PAGE_OPS and keepGoing) {
      let op = ops[i];
      let opCost = newEdgeOpSize(op);
      if (out.size() > 0 and cost + opCost > PUBLISH_STAGING_PAGE_BUDGET) {
        keepGoing := false;
      } else {
        out.add(op);
        cost += opCost;
        i += 1;
      };
    };
    { ops = out.toArray(); nextOffset = i };
  };

  func takeMappingsPage(mappings : [(Text, NodeId)], offset : Nat) : StagedMappingsPage {
    let out = List.empty<(Text, NodeId)>();
    var i = offset;
    var cost : Nat = 0;
    var keepGoing = true;
    while (i < mappings.size() and out.size() < PUBLISH_STAGING_MAX_PAGE_OPS and keepGoing) {
      let pair = mappings[i];
      let pairCost = newMappingPairSize(pair);
      if (out.size() > 0 and cost + pairCost > PUBLISH_STAGING_PAGE_BUDGET) {
        keepGoing := false;
      } else {
        out.add(pair);
        cost += pairCost;
        i += 1;
      };
    };
    { mappings = out.toArray(); nextOffset = i };
  };

  public shared ({ caller }) func beginPublishStaging() : async Text {
    requireUserAccess(caller, "stage a publish");
    cleanupPublishStaging();
    // One active staging per caller; cap total active stagings globally.
    let mine = List.empty<Text>();
    for ((id, st) in publishStaging.entries()) {
      if (Principal.equal(st.owner, caller)) { mine.add(id) };
    };
    for (id in mine.values()) { publishStaging.remove(id) };
    if (publishStaging.size() >= PUBLISH_STAGING_MAX_ACTIVE) {
      var oldestId : ?Text = null;
      var oldestTime : Int = Time.now() + 1;
      for ((id, st) in publishStaging.entries()) {
        if (st.createdAt < oldestTime) { oldestTime := st.createdAt; oldestId := ?id };
      };
      switch (oldestId) { case (?id) { publishStaging.remove(id) }; case (null) {} };
    };
    publishStagingCounter += 1;
    let stagingId = "ps-" # publishStagingCounter.toText() # "-" # Time.now().toText();
    publishStaging.add(stagingId, {
      owner = caller;
      createdAt = Time.now();
      bytes = 0;
      nodes = List.empty<SourceGraphNodeInput>();
      edges = List.empty<SourceGraphEdgeInput>();
      mappings = List.empty<(Text, NodeId)>();
      preview = null;
      commitMappings = null;
    });
    stagingId
  };

  public shared ({ caller }) func appendPublishStagingNodes(
    stagingId : Text,
    nodes : [SourceGraphNodeInput]
  ) : async PublishStagingResult {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err("Not authorized");
    };
    cleanupPublishStaging();
    switch (ownedPublishStaging(stagingId, caller)) {
      case (null) { #err("Publish staging expired; reopen preview") };
      case (?st) {
        let addedBytes = nodeInputBytes(nodes);
        if (st.nodes.size() + nodes.size() > PUBLISH_STAGING_MAX_NODES) {
          return #err("Too many nodes in publish staging");
        };
        if (st.bytes + addedBytes > PUBLISH_STAGING_MAX_BYTES) {
          return #err("Publish staging is too large");
        };
        for (node in nodes.vals()) { st.nodes.add(node) };
        publishStaging.add(stagingId, { st with bytes = st.bytes + addedBytes });
        #ok;
      };
    };
  };

  public shared ({ caller }) func appendPublishStagingEdges(
    stagingId : Text,
    edges : [SourceGraphEdgeInput]
  ) : async PublishStagingResult {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err("Not authorized");
    };
    cleanupPublishStaging();
    switch (ownedPublishStaging(stagingId, caller)) {
      case (null) { #err("Publish staging expired; reopen preview") };
      case (?st) {
        let addedBytes = edgeInputBytes(edges);
        if (st.edges.size() + edges.size() > PUBLISH_STAGING_MAX_EDGES) {
          return #err("Too many edges in publish staging");
        };
        if (st.bytes + addedBytes > PUBLISH_STAGING_MAX_BYTES) {
          return #err("Publish staging is too large");
        };
        for (edge in edges.vals()) { st.edges.add(edge) };
        publishStaging.add(stagingId, { st with bytes = st.bytes + addedBytes });
        #ok;
      };
    };
  };

  public shared ({ caller }) func appendPublishStagingMappings(
    stagingId : Text,
    mappings : [(Text, NodeId)]
  ) : async PublishStagingResult {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #err("Not authorized");
    };
    cleanupPublishStaging();
    switch (ownedPublishStaging(stagingId, caller)) {
      case (null) { #err("Publish staging expired; reopen preview") };
      case (?st) {
        let addedBytes = mappingInputBytes(mappings);
        if (st.mappings.size() + mappings.size() > PUBLISH_STAGING_MAX_MAPPINGS) {
          return #err("Too many mappings in publish staging");
        };
        if (st.bytes + addedBytes > PUBLISH_STAGING_MAX_BYTES) {
          return #err("Publish staging is too large");
        };
        for (pair in mappings.vals()) { st.mappings.add(pair) };
        publishStaging.add(stagingId, { st with bytes = st.bytes + addedBytes });
        #ok;
      };
    };
  };

  public shared ({ caller }) func previewStagedPublish(stagingId : Text) : async StagedPublishPreview {
    requireUserAccess(caller, "preview publish");
    cleanupPublishStaging();
    switch (ownedPublishStaging(stagingId, caller)) {
      case (null) { Runtime.trap("Publish staging expired; reopen preview") };
      case (?st) {
        let input : PublishSourceGraphInput = {
          nodes = st.nodes.toArray();
          edges = st.edges.toArray();
        };
        let result = previewLogic(caller, input, st.mappings.toArray());
        var curations : Nat = 0;
        var swarms : Nat = 0;
        var locations : Nat = 0;
        var lawEntities : Nat = 0;
        var interpEntities : Nat = 0;
        var withAttrs : Nat = 0;
        var withSources : Nat = 0;
        for (op in result.nodeOperations.vals()) {
          switch (op.action) {
            case (#create) {
              if (op.nodeType == "curation") { curations += 1 }
              else if (op.nodeType == "swarm") { swarms += 1 }
              else if (op.nodeType == "location") { locations += 1 }
              else if (op.nodeType == "lawEntity") { lawEntities += 1 }
              else if (op.nodeType == "interpEntity") { interpEntities += 1 };
              if (op.attributes.size() > 0) { withAttrs += 1 };
            };
            case (#update(changes)) {
              if (changes.size() > 0) { withAttrs += 1 };
            };
          };
          if (op.sourceChanges.size() > 0) { withSources += 1 };
        };
        publishStaging.add(stagingId, { st with preview = ?result });
        {
          summary = result.summary;
          buzzCost = result.buzzCost;
          perTypeCreates = {
            curation = curations;
            swarm = swarms;
            location = locations;
            lawEntity = lawEntities;
            interpEntity = interpEntities;
          };
          nodeOperationCount = result.nodeOperations.size();
          edgeOperationCount = result.edgeOperations.size();
          nodeOpsWithAttributesCount = withAttrs;
          nodeOpsWithSourcesCount = withSources;
          targetPublishedGraphId = result.targetPublishedGraphId;
          baseExtensionIndex = result.baseExtensionIndex;
        }
      };
    };
  };

  public query ({ caller }) func getStagedPreviewNodeOps(
    stagingId : Text,
    offset : Nat
  ) : async StagedNodeOpsPage {
    requireUserAccess(caller, "read preview details");
    switch (ownedPublishStaging(stagingId, caller)) {
      case (null) { Runtime.trap("Publish staging not found") };
      case (?st) {
        switch (st.preview) {
          case (null) { Runtime.trap("Preview not ready") };
          case (?result) { takeNodeOpsPage(result.nodeOperations, offset) };
        };
      };
    };
  };

  public query ({ caller }) func getStagedPreviewEdgeOps(
    stagingId : Text,
    offset : Nat
  ) : async StagedEdgeOpsPage {
    requireUserAccess(caller, "read preview details");
    switch (ownedPublishStaging(stagingId, caller)) {
      case (null) { Runtime.trap("Publish staging not found") };
      case (?st) {
        switch (st.preview) {
          case (null) { Runtime.trap("Preview not ready") };
          case (?result) { takeEdgeOpsPage(result.edgeOperations, offset) };
        };
      };
    };
  };

  public shared ({ caller }) func commitStagedPublish(
    stagingId : Text,
    comment : Text
  ) : async StagedPublishCommitResult {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return #error({ message = "Not authorized"; failedAt = null });
    };
    cleanupPublishStaging();
    switch (ownedPublishStaging(stagingId, caller)) {
      case (null) { #error({ message = "Publish staging expired; reopen preview"; failedAt = null }) };
      case (?st) {
        let input : PublishSourceGraphInput = {
          nodes = st.nodes.toArray();
          edges = st.edges.toArray();
        };
        let result = commitPublishLogic(caller, input, st.mappings.toArray(), comment);
        switch (result) {
          case (#success(success)) {
            publishStaging.add(stagingId, {
              owner = st.owner;
              createdAt = Time.now();
              bytes = 0;
              nodes = List.empty<SourceGraphNodeInput>();
              edges = List.empty<SourceGraphEdgeInput>();
              mappings = List.empty<(Text, NodeId)>();
              preview = null;
              commitMappings = ?success.nodeMappings;
            });
            #success({
              message = success.message;
              publishedSourceGraphId = success.publishedSourceGraphId;
              buzzCost = success.buzzCost;
              nodeMappingCount = success.nodeMappings.size();
            })
          };
          case (#error(err)) { #error(err) };
        };
      };
    };
  };

  public shared ({ caller }) func getStagedCommitMappings(
    stagingId : Text,
    offset : Nat
  ) : async StagedMappingsPage {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      Runtime.trap("Unauthorized: Only users can read publish mappings");
    };
    cleanupPublishStaging();
    switch (ownedPublishStaging(stagingId, caller)) {
      case (null) { Runtime.trap("Publish staging not found") };
      case (?st) {
        switch (st.commitMappings) {
          case (null) { Runtime.trap("No committed mappings") };
          case (?mappings) { takeMappingsPage(mappings, offset) };
        };
      };
    };
  };

  public shared ({ caller }) func discardPublishStaging(stagingId : Text) : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #user)) {
      return;
    };
    switch (ownedPublishStaging(stagingId, caller)) {
      case (null) {};
      case (?_) { publishStaging.remove(stagingId) };
    };
  };

  // ─── Graph Helper Functions ─────────────────────────────────────────────────

  // ─── generatePublishedSourceGraphId: unique ID for a published source graph ───
  func generatePublishedSourceGraphId(creator : Principal) : Text {
    "published-" # Time.now().toText() # "-" # creator.hash().toText()
  };

  // Current profile names for published graph authors. Stored creatorName /
  // extendedByName are snapshots from publish time; prefer the live profile so
  // renames (and profiles created after publishing) show up.
  func currentAuthorName(principal : Principal, fallback : Text) : Text {
    switch (userProfiles.get(principal)) {
      case (?profile) { profile.name };
      case (null) { fallback };
    };
  };

  func appendUniqueName(names : [Text], name : Text) : [Text] {
    if (names.find<Text>(func (n : Text) : Bool { n == name }) != null) {
      names;
    } else {
      names.concat([name]);
    };
  };

  func withCurrentAuthorNames(m : PublishedSourceGraphMeta) : PublishedSourceGraphMeta {
    let creatorName = currentAuthorName(m.creator, m.creatorName);
    let extensionLog = m.extensionLog.map(func (e : ExtensionEntry) : ExtensionEntry {
      { e with extendedByName = currentAuthorName(e.extendedBy, e.extendedByName) }
    });
    var authors : [Text] = [];
    authors := appendUniqueName(authors, creatorName);
    for (e in extensionLog.vals()) {
      authors := appendUniqueName(authors, e.extendedByName);
    };
    { m with creatorName; extensionLog; authors };
  };

  // ─── getAllPublishedSourceGraphs: Return all published source graph metadata ──
  public query func getAllPublishedSourceGraphs() : async [PublishedSourceGraphMeta] {
    publishedSourceGraphs.values().map(func (m : PublishedSourceGraphMeta) : PublishedSourceGraphMeta {
      withCurrentAuthorNames(m);
    }).toArray()
  };

  // ─── linkWallet: Bind the caller's principal to an EVM wallet via a ──────────
  // signature. The message must contain "Principal: <caller>" and the signature
  // must recover to the claimed wallet. One wallet per principal; re-linking is
  // allowed with a fresh message (same message cannot be replayed). Returns the
  // specific failure reason so the UI can surface it.
  public shared ({ caller }) func linkWallet(wallet : Text, message : Text, signature : Text) : async { #ok : (); #err : Text } {
    if (caller.isAnonymous()) { return #err "anonymous" };
    switch (EvmRecovery.recoverAddress(message, signature, EvmRecovery.newContext())) {
      case (null) { return #err "invalid signature" };
      case (?recovered) {
        if (EvmRecovery.normalizeAddress(recovered) != EvmRecovery.normalizeAddress(wallet)) {
          return #err "address mismatch";
        };
        if (not message.contains(#text ("Principal: " # caller.toText()))) { return #err "principal not in message" };
        switch (walletLinks.get(caller)) {
          case (?link) {
            if (link.lastNonce == message) { return #err "signature already used" };
          };
          case (null) {};
        };
        walletLinks.add(caller, { wallet = wallet; linkedAt = Time.now(); lastNonce = message });
        #ok;
      };
    };
  };

  public query ({ caller }) func getLinkedWallet() : async ?Text {
    switch (walletLinks.get(caller)) {
      case (null) { null };
      case (?link) { ?link.wallet };
    };
  };

  public shared ({ caller }) func unlinkWallet() : async Bool {
    if (caller.isAnonymous()) { return false };
    switch (walletLinks.get(caller)) {
      case (null) { false };
      case (?_) {
        walletLinks.remove(caller);
        true;
      };
    };
  };

  // ─── recordJuiceboxProject: Record the Juicebox project launched for a ───────
  // published graph. Only the graph's creator can record, and only with the
  // wallet currently linked to their principal. One project per graph.
  public shared ({ caller }) func recordJuiceboxProject(
    graphId : Text,
    projectId : Nat,
    chainId : Nat,
    ownerWallet : Text,
  ) : async { #ok : (); #err : Text } {
    if (caller.isAnonymous()) { return #err "anonymous" };
    switch (publishedSourceGraphs.get(graphId)) {
      case (null) { return #err "graph not found" };
      case (?meta) {
        if (meta.creator != caller) { return #err "not the graph creator" };
        switch (walletLinks.get(caller)) {
          case (null) { return #err "wallet not linked" };
          case (?link) {
            if (EvmRecovery.normalizeAddress(link.wallet) != EvmRecovery.normalizeAddress(ownerWallet)) {
              return #err "wallet mismatch";
            };
          };
        };
        if (projectId == 0) { return #err "invalid project id" };
        switch (juiceboxProjects.get(graphId)) {
          case (?_) { return #err "already recorded" };
          case (null) {};
        };
        juiceboxProjects.add(graphId, {
          projectId = projectId;
          chainId = chainId;
          launchedBy = caller;
          launchedAt = Time.now();
          ownerWallet = ownerWallet;
        });
        #ok;
      };
    };
  };

  public query func getJuiceboxProjects() : async [JuiceboxProjectView] {
    let entries = juiceboxProjects.toArray();
    entries.map(func(e : (Text, JuiceboxProject)) : JuiceboxProjectView {
      let (graphId, p) = e;
      {
        publishedGraphId = graphId;
        projectId = p.projectId;
        chainId = p.chainId;
        launchedBy = p.launchedBy;
        launchedAt = p.launchedAt;
        ownerWallet = p.ownerWallet;
      };
    });
  };

  // ─── updateSourceGraphArtwork: Store artwork for a published graph ────────────
  public shared ({ caller }) func updateSourceGraphArtwork(id : Text, dataUrl : Text) : async Bool {
    switch (publishedSourceGraphs.get(id)) {
      case (null) { false };
      case (?meta) {
        if (meta.creator != caller and not AccessControl.isAdmin(accessControlState, caller)) { return false };
        let updated : PublishedSourceGraphMeta = { meta with artworkDataUrl = ?dataUrl };
        publishedSourceGraphs.add(id, updated);
        ignore bumpPublishedGraphRevision(id);
        true;
      };
    };
  };

  // ─── updateSourceGraphTerrainParams: Store terrain params for a published graph ─
  public shared ({ caller }) func updateSourceGraphTerrainParams(id : Text, paramsJson : Text) : async Bool {
    switch (publishedSourceGraphs.get(id)) {
      case (null) { false };
      case (?meta) {
        if (meta.creator != caller and not AccessControl.isAdmin(accessControlState, caller)) { return false };
        let updated : PublishedSourceGraphMeta = { meta with terrainParams = ?paramsJson };
        publishedSourceGraphs.add(id, updated);
        ignore bumpPublishedGraphRevision(id);
        true;
      };
    };
  };

  // ─── saveVoxelWorldEdits: Merge voxel world edits for a published graph ───────
  public shared func saveVoxelWorldEdits(
    name : Text,
    blockEdits : [VoxelBlockEdit],
    graffitiAdds : [VoxelGraffiti],
    graffitiRemoves : [Text],
    weightChanges : [VoxelWeightChange],
    shieldAdds : [VoxelShield],
    shieldRemoves : [Text],
  ) : async Bool {
    let current = switch (voxelWorldEdits.get(name)) {
      case (?w) { w };
      case (null) {
        {
          blockEdits = Map.empty<Text, Nat8>();
          graffiti = Map.empty<Text, VoxelGraffiti>();
        }
      };
    };
    for (be in blockEdits.vals()) {
      let key = be.x.toText() # "," # be.y.toText() # "," # be.z.toText();
      current.blockEdits.add(key, be.v);
    };
    for (g in graffitiAdds.vals()) {
      current.graffiti.add(g.id, g);
    };
    for (id in graffitiRemoves.vals()) {
      current.graffiti.remove(id);
    };
    if (current.blockEdits.size() > 100_000) {
      return false;
    };
    if (current.graffiti.size() > 200) {
      return false;
    };
    voxelWorldEdits.add(name, current);

    // Graphite weight changes (merge deltas, clamped at 0).
    let currentWeights = switch (voxelWorldWeights.get(name)) {
      case (?w) { w };
      case (null) { Map.empty<Text, Nat>() };
    };
    for (wc in weightChanges.vals()) {
      let key = wc.graffitiId # VOXEL_WEIGHT_SEP # wc.nodeId;
      let cur = switch (currentWeights.get(key)) {
        case (?v) { v };
        case (null) { 0 };
      };
      let nextI = Int.fromNat(cur) + wc.delta;
      if (nextI <= 0) {
        currentWeights.remove(key);
      } else {
        currentWeights.add(key, Int.abs(nextI));
      };
    };
    if (currentWeights.size() > 5000) {
      return false;
    };
    if (currentWeights.size() > 0) {
      voxelWorldWeights.add(name, currentWeights);
    } else {
      voxelWorldWeights.remove(name);
    };

    // Protective shields (world name -> shieldId -> shield).
    let currentShields = switch (voxelWorldShields.get(name)) {
      case (?w) { w };
      case (null) { Map.empty<Text, VoxelShield>() };
    };
    for (s in shieldAdds.vals()) {
      currentShields.add(s.id, s);
    };
    for (id in shieldRemoves.vals()) {
      currentShields.remove(id);
    };
    if (currentShields.size() > 200) {
      return false;
    };
    if (currentShields.size() > 0) {
      voxelWorldShields.add(name, currentShields);
    } else {
      voxelWorldShields.remove(name);
    };
    true
  };

  // ─── getVoxelWorldEdits: Return voxel world edits for a published graph ───────
  public query func getVoxelWorldEdits(name : Text) : async ?{
    blockEdits : [VoxelBlockEdit];
    graffiti : [VoxelGraffiti];
    weights : [{ graffitiId : Text; nodeId : Text; weight : Nat }];
    shields : [VoxelShield];
  } {
    switch (voxelWorldEdits.get(name)) {
      case (null) { null };
      case (?w) {
        let parsed = List.empty<VoxelBlockEdit>();
        for ((key, v) in w.blockEdits.entries()) {
          let parts = key.split(#text ",");
          let xs = parts.toArray();
          let atoi = func(s : Text) : Nat {
            switch (Nat.fromText(s)) { case (?n) { n }; case (null) { 0 } }
          };
          parsed.add({
            x = atoi(xs[0]);
            y = atoi(xs[1]);
            z = atoi(xs[2]);
            v;
          });
        };
        let weights = List.empty<{ graffitiId : Text; nodeId : Text; weight : Nat }>();
        switch (voxelWorldWeights.get(name)) {
          case (null) {};
          case (?wm) {
            for ((key, weight) in wm.entries()) {
              let parts = key.split(#text VOXEL_WEIGHT_SEP).toArray();
              if (parts.size() >= 2) {
                weights.add({ graffitiId = parts[0]; nodeId = parts[1]; weight });
              };
            };
          };
        };
        let shields = List.empty<VoxelShield>();
        switch (voxelWorldShields.get(name)) {
          case (null) {};
          case (?sm) {
            for ((_, s) in sm.entries()) {
              shields.add(s);
            };
          };
        };
        ?{
          blockEdits = parsed.toArray();
          graffiti = w.graffiti.values().toArray();
          weights = weights.toArray();
          shields = shields.toArray();
        }
      };
    };
  };

  // ─── Published graph data helpers (flat O(N) collection + paged queries) ────

  func graphTextCost(t : Text) : Nat {
    t.encodeUtf8().size() + 4;
  };

  func graphWeightedAttributesCost(attrs : [WeightedAttribute]) : Nat {
    var total : Nat = 8;
    for (wa in attrs.vals()) {
      total += 16 + graphTextCost(wa.key);
      for (wv in wa.weightedValues.vals()) {
        total += 12 + graphTextCost(wv.value) + 8;
      };
    };
    total;
  };

  func graphSourcesCost(sources : [SourceRef]) : Nat {
    var total : Nat = 8;
    for (s in sources.vals()) {
      total += 16 + graphTextCost(s.name) + graphTextCost(s.url);
    };
    total;
  };

  func graphCurationCost(c : Curation) : Nat {
    80 + graphTextCost(c.id) + graphTextCost(c.name) + graphWeightedAttributesCost(c.customAttributes) + graphSourcesCost(c.sources);
  };

  func graphSwarmCost(sw : Swarm) : Nat {
    var total = 96 + graphTextCost(sw.id) + graphTextCost(sw.name) + graphWeightedAttributesCost(sw.customAttributes) + graphSourcesCost(sw.sources);
    for (t in sw.tags.vals()) { total += graphTextCost(t) };
    switch (sw.forkSource) { case (?v) { total += graphTextCost(v) + 8 }; case (null) {} };
    total;
  };

  func graphLocationCost(loc : Location) : Nat {
    80 + graphTextCost(loc.id) + graphTextCost(loc.title) + graphTextCost(loc.parentSwarmId) + graphWeightedAttributesCost(loc.customAttributes) + graphSourcesCost(loc.sources);
  };

  func graphLawTokenCost(lt : LawToken) : Nat {
    80 + graphTextCost(lt.id) + graphTextCost(lt.tokenLabel) + graphTextCost(lt.parentLocationId) + graphWeightedAttributesCost(lt.customAttributes) + graphSourcesCost(lt.sources);
  };

  func graphInterpTokenCost(it : InterpretationToken) : Nat {
    var total = 96 + graphTextCost(it.id) + graphTextCost(it.title) + graphTextCost(it.parentLawTokenId) + graphWeightedAttributesCost(it.customAttributes) + graphSourcesCost(it.sources);
    for (cv in it.contentVersions.vals()) {
      total += 48 + graphTextCost(cv.content);
    };
    total;
  };

  func graphEdgeCost(e : GraphEdge) : Nat {
    64 + graphTextCost(e.source) + graphTextCost(e.target) + graphTextCost(e.edgeLabel);
  };

  func collectPublishedGraphData(publishedId : Text) : ?GraphData {
    let matchingCurations = List.empty<Curation>();
    for ((cid, curation) in curationMap.entries()) {
      switch (curationToPublishedGraphId.get(cid)) {
        case (?pid) {
          if (pid == publishedId) { matchingCurations.add(curation) };
        };
        case (null) {};
      };
    };
    if (matchingCurations.isEmpty()) { return null };

    let publishedNodeIds = Set.empty<NodeId>();
    let collectedSwarms = List.empty<Swarm>();
    let collectedLocations = List.empty<Location>();
    let collectedLawTokens = List.empty<LawToken>();
    let collectedInterpTokens = List.empty<InterpretationToken>();

    for (curation in matchingCurations.values()) {
      publishedNodeIds.add(curation.id);
    };
    for (swarm in swarmMap.values()) {
      if (publishedNodeIds.contains(swarm.parentCurationId)) {
        collectedSwarms.add(swarm);
        publishedNodeIds.add(swarm.id);
      };
    };
    for (location in locationMap.values()) {
      if (publishedNodeIds.contains(location.parentSwarmId)) {
        collectedLocations.add(location);
        publishedNodeIds.add(location.id);
      };
    };
    for (lt in lawTokenMap.values()) {
      if (publishedNodeIds.contains(lt.parentLocationId)) {
        collectedLawTokens.add(lt);
        publishedNodeIds.add(lt.id);
      };
    };
    for (it in interpretationTokenMap.values()) {
      if (publishedNodeIds.contains(it.parentLawTokenId)) {
        collectedInterpTokens.add(it);
        publishedNodeIds.add(it.id);
      };
    };

    let collectedEdges = List.empty<GraphEdge>();
    for ((sourceId, edgeList) in sourceEdges.entries()) {
      if (publishedNodeIds.contains(sourceId)) {
        for (edge in edgeList.values()) {
          if (publishedNodeIds.contains(edge.target)) {
            collectedEdges.add({
              source = edge.source;
              target = edge.target;
              edgeLabel = aggregateWeightedLabels(edge.weightedLabels);
              directionality = edge.directionality;
            });
          };
        };
      };
    };

    ?{
      curations = matchingCurations.toArray();
      swarms = collectedSwarms.toArray();
      locations = collectedLocations.toArray();
      lawTokens = collectedLawTokens.toArray();
      interpretationTokens = collectedInterpTokens.toArray();
      rootNodes = [];
      edges = collectedEdges.toArray();
      sources = [];
    };
  };

  func graphSliceBudget() : Nat {
    1_600_000;
  };

  func graphSlicePageStarts(data : GraphData, budget : Nat) : [Nat] {
    let starts = List.empty<Nat>();
    starts.add(0);
    var index : Nat = 0;
    var cost : Nat = 0;

    for (c in data.curations.vals()) {
      let itemCost = graphCurationCost(c);
      if (cost > 0 and cost + itemCost > budget) {
        starts.add(index);
        cost := 0;
      };
      cost += itemCost;
      index += 1;
    };
    for (sw in data.swarms.vals()) {
      let itemCost = graphSwarmCost(sw);
      if (cost > 0 and cost + itemCost > budget) {
        starts.add(index);
        cost := 0;
      };
      cost += itemCost;
      index += 1;
    };
    for (loc in data.locations.vals()) {
      let itemCost = graphLocationCost(loc);
      if (cost > 0 and cost + itemCost > budget) {
        starts.add(index);
        cost := 0;
      };
      cost += itemCost;
      index += 1;
    };
    for (lt in data.lawTokens.vals()) {
      let itemCost = graphLawTokenCost(lt);
      if (cost > 0 and cost + itemCost > budget) {
        starts.add(index);
        cost := 0;
      };
      cost += itemCost;
      index += 1;
    };
    for (it in data.interpretationTokens.vals()) {
      let itemCost = graphInterpTokenCost(it);
      if (cost > 0 and cost + itemCost > budget) {
        starts.add(index);
        cost := 0;
      };
      cost += itemCost;
      index += 1;
    };
    for (edge in data.edges.vals()) {
      let itemCost = graphEdgeCost(edge);
      if (cost > 0 and cost + itemCost > budget) {
        starts.add(index);
        cost := 0;
      };
      cost += itemCost;
      index += 1;
    };

    starts.toArray();
  };

  public query func getPublishedSourceGraph(publishedId : Text) : async ?GraphData {
    collectPublishedGraphData(publishedId)
  };

  public query func getPublishedGraphPageStarts(publishedId : Text) : async ?[Nat] {
    switch (collectPublishedGraphData(publishedId)) {
      case (null) { null };
      case (?data) { ?graphSlicePageStarts(data, graphSliceBudget()) };
    };
  };

  public query func getPublishedGraphSlice(publishedId : Text, cursor : Nat) : async ?PublishedGraphSlice {
    switch (collectPublishedGraphData(publishedId)) {
      case (null) { null };
      case (?data) {
        let sliceBudget = graphSliceBudget();
        let curations = List.empty<Curation>();
        let swarms = List.empty<Swarm>();
        let locations = List.empty<Location>();
        let lawTokens = List.empty<LawToken>();
        let interpTokens = List.empty<InterpretationToken>();
        let edges = List.empty<GraphEdge>();
        var index : Nat = 0;
        var cost : Nat = 0;
        var done = false;
        var nextCursor : ?Nat = null;

        for (c in data.curations.vals()) {
          if (not done) {
            if (index >= cursor) {
              let itemCost = graphCurationCost(c);
              if (cost > 0 and cost + itemCost > sliceBudget) {
                nextCursor := ?index;
                done := true;
              } else {
                curations.add(c);
                cost += itemCost;
              };
            };
            if (not done) { index += 1 };
          };
        };
        for (sw in data.swarms.vals()) {
          if (not done) {
            if (index >= cursor) {
              let itemCost = graphSwarmCost(sw);
              if (cost > 0 and cost + itemCost > sliceBudget) {
                nextCursor := ?index;
                done := true;
              } else {
                swarms.add(sw);
                cost += itemCost;
              };
            };
            if (not done) { index += 1 };
          };
        };
        for (loc in data.locations.vals()) {
          if (not done) {
            if (index >= cursor) {
              let itemCost = graphLocationCost(loc);
              if (cost > 0 and cost + itemCost > sliceBudget) {
                nextCursor := ?index;
                done := true;
              } else {
                locations.add(loc);
                cost += itemCost;
              };
            };
            if (not done) { index += 1 };
          };
        };
        for (lt in data.lawTokens.vals()) {
          if (not done) {
            if (index >= cursor) {
              let itemCost = graphLawTokenCost(lt);
              if (cost > 0 and cost + itemCost > sliceBudget) {
                nextCursor := ?index;
                done := true;
              } else {
                lawTokens.add(lt);
                cost += itemCost;
              };
            };
            if (not done) { index += 1 };
          };
        };
        for (it in data.interpretationTokens.vals()) {
          if (not done) {
            if (index >= cursor) {
              let itemCost = graphInterpTokenCost(it);
              if (cost > 0 and cost + itemCost > sliceBudget) {
                nextCursor := ?index;
                done := true;
              } else {
                interpTokens.add(it);
                cost += itemCost;
              };
            };
            if (not done) { index += 1 };
          };
        };
        for (edge in data.edges.vals()) {
          if (not done) {
            if (index >= cursor) {
              let itemCost = graphEdgeCost(edge);
              if (cost > 0 and cost + itemCost > sliceBudget) {
                nextCursor := ?index;
                done := true;
              } else {
                edges.add(edge);
                cost += itemCost;
              };
            };
            if (not done) { index += 1 };
          };
        };

        ?{
          curations = curations.toArray();
          swarms = swarms.toArray();
          locations = locations.toArray();
          lawTokens = lawTokens.toArray();
          interpretationTokens = interpTokens.toArray();
          edges = edges.toArray();
          nextCursor;
        };
      };
    };
  };

  // ─── Chat: ensure channel exists and add member ────────────────────────────

  func ensureChatMember(channelId : Text, channelName : Text, isSubchannel : Bool, parentCuration : ?Text, member : Principal) {
    switch (chatChannels.get(channelId)) {
      case (null) {
        let newChannel : ChatChannel = {
          id = channelId;
          name = channelName;
          isSubchannel;
          parentCuration;
          members = List.singleton<Principal>(member);
          messages = List.empty<ChatMessage>();
          unreadCounts = Map.empty<Principal, Nat>();
        };
        chatChannels.add(channelId, newChannel);
      };
      case (?channel) {
        if (not channel.members.contains(member)) {
          channel.members.add(member);
        };
      };
    };
  };

  // ─── getChannels: Returns channels where caller is a member ────────────────

  public shared query ({ caller }) func getChannels() : async [ChatChannelSummary] {
    if (caller.isAnonymous()) { return [] };
    let result = List.empty<ChatChannelSummary>();
    for ((_, channel) in chatChannels.entries()) {
      if (channel.id.startsWith(#text("group:"))) {
        let unreadCount = switch (channel.unreadCounts.get(caller)) {
          case (?n) { n };
          case (null) { 0 };
        };
        result.add({
          id = channel.id;
          name = channel.name;
          isSubchannel = channel.isSubchannel;
          parentCuration = channel.parentCuration;
          unreadCount;
        });
      };
    };
    result.toArray();
  };

  // ─── sendMessage: Members-only message send ────────────────────────────────

  public shared ({ caller }) func sendMessage(channelId : Text, text : Text) : async { #ok; #err : Text } {
    if (caller.isAnonymous()) { return #err("Not authenticated") };
    switch (chatChannels.get(channelId)) {
      case (null) { return #err("Channel not found") };
      case (?channel) {
        if (not channel.members.contains(caller)) {
          channel.members.add(caller);
        };
        let senderName = switch (userProfiles.get(caller)) {
          case (?profile) { profile.name };
          case (null) { caller.toText() };
        };
        let msg : ChatMessage = {
          sender = caller;
          senderName;
          timestamp = Time.now();
          text;
        };
        channel.messages.add(msg);
        // Cap at 100 messages — drop oldest if over limit
        if (channel.messages.size() > 100) {
          let sz = channel.messages.size();
          let kept = channel.messages.sliceToArray((sz - 100).toInt(), sz.toInt());
          channel.messages.clear();
          channel.messages.addAll(kept.values());
        };
        // Increment unread for all members except sender
        for (member in channel.members.values()) {
          if (not Principal.equal(member, caller)) {
            let current = switch (channel.unreadCounts.get(member)) {
              case (?n) { n };
              case (null) { 0 };
            };
            channel.unreadCounts.add(member, current + 1);
          };
        };
        #ok
      };
    };
  };

  // ─── getMessages: Members-only fetch; resets caller unread count ────────────

  public shared ({ caller }) func getMessages(channelId : Text) : async { #ok : [ChatMessage]; #err : Text } {
    if (caller.isAnonymous()) { return #err("Not authenticated") };
    switch (chatChannels.get(channelId)) {
      case (null) { return #err("Channel not found") };
      case (?channel) {
        if (not channel.members.contains(caller)) {
          channel.members.add(caller);
        };
        channel.unreadCounts.add(caller, 0);
        #ok(channel.messages.toArray())
      };
    };
  };

  // ─── Forum Helpers ──────────────────────────────────────────────────────────

  func forumVoteStats(votes : List.List<ForumVote>, caller : Principal) : (Nat, Nat, ?Int) {
    var up = 0;
    var down = 0;
    var uv : ?Int = null;
    for (v in votes.values()) {
      if (v.vote == 1) { up += 1 } else { down += 1 };
      if (Principal.equal(v.voter, caller)) { uv := ?v.vote };
    };
    (up, down, uv);
  };

  func applyVote(votes : List.List<ForumVote>, caller : Principal, vote : Int) {
    var existing : ?Int = null;
    let cleaned = List.empty<ForumVote>();
    for (v in votes.values()) {
      if (Principal.equal(v.voter, caller)) {
        existing := ?v.vote;
      } else {
        cleaned.add(v);
      };
    };
    votes.clear();
    for (v in cleaned.values()) { votes.add(v) };
    switch (existing) {
      case (?v) { if (v != vote) { votes.add({ voter = caller; vote }) } };
      case (null) { votes.add({ voter = caller; vote }) };
    };
  };

  func computePostSummary(post : ForumPost, caller : Principal) : ForumPostSummary {
    let (upvotes, downvotes, userVote) = forumVoteStats(post.votes, caller);
    {
      id = post.id;
      title = post.title;
      author = post.author;
      authorName = post.authorName;
      tags = post.tags.toArray();
      createdAt = post.createdAt;
      upvotes;
      downvotes;
      replyCount = post.replies.size();
      userVote;
    };
  };

  func computeReplyDetail(reply : ForumReply, caller : Principal) : ForumReplyDetail {
    let (upvotes, downvotes, userVote) = forumVoteStats(reply.votes, caller);
    {
      id = reply.id;
      author = reply.author;
      authorName = reply.authorName;
      text = reply.text;
      createdAt = reply.createdAt;
      upvotes;
      downvotes;
      userVote;
    };
  };

  func computePostDetail(post : ForumPost, caller : Principal) : ForumPostDetail {
    let (upvotes, downvotes, userVote) = forumVoteStats(post.votes, caller);
    let replyList = List.empty<ForumReplyDetail>();
    for (r in post.replies.values()) {
      replyList.add(computeReplyDetail(r, caller));
    };
    {
      id = post.id;
      title = post.title;
      content = post.content;
      author = post.author;
      authorName = post.authorName;
      tags = post.tags.toArray();
      createdAt = post.createdAt;
      upvotes;
      downvotes;
      userVote;
      replies = replyList.toArray();
    };
  };

  // ─── Forum: createPost ──────────────────────────────────────────────────────

  public shared ({ caller }) func createForumPost(title : Text, content : Text, tags : [Text]) : async { #ok : Text; #err : Text } {
    if (caller.isAnonymous()) { return #err("Not authenticated") };
    let trimmedTitle = title.trim(#char ' ');
    let trimmedContent = content.trim(#char ' ');
    if (trimmedTitle.size() == 0) { return #err("Title is required") };
    if (trimmedContent.size() == 0) { return #err("Content is required") };
    if (trimmedTitle.size() > 200) { return #err("Title too long (max 200 chars)") };
    if (trimmedContent.size() > 5000) { return #err("Content too long (max 5000 chars)") };
    let authorName = switch (userProfiles.get(caller)) {
      case (?p) { p.name };
      case (null) { caller.toText() };
    };
    let id = "post-" # nextForumId.toText();
    nextForumId += 1;
    let tagList = List.empty<Text>();
    for (t in tags.vals()) {
      let trimmed = t.trim(#char ' ');
      if (trimmed.size() > 0) { tagList.add(trimmed) };
    };
    let post : ForumPost = {
      id;
      title = trimmedTitle;
      content = trimmedContent;
      author = caller;
      authorName;
      tags = tagList;
      createdAt = Time.now();
      var votes = List.empty<ForumVote>();
      var replies = List.empty<ForumReply>();
      var nextReplyId = 0;
    };
    forumPosts.add(id, post);
    #ok(id);
  };

  // ─── Forum: getPosts ────────────────────────────────────────────────────────

  public shared query ({ caller }) func getForumPosts() : async [ForumPostSummary] {
    if (caller.isAnonymous()) { return [] };
    let result = List.empty<ForumPostSummary>();
    for ((_, post) in forumPosts.entries()) {
      result.add(computePostSummary(post, caller));
    };
    result.toArray();
  };

  // ─── Forum: getPost ─────────────────────────────────────────────────────────

  public shared query ({ caller }) func getForumPost(postId : Text) : async ?ForumPostDetail {
    if (caller.isAnonymous()) { return null };
    switch (forumPosts.get(postId)) {
      case (?post) { ?computePostDetail(post, caller) };
      case (null) { null };
    };
  };

  // ─── Forum: addReply ────────────────────────────────────────────────────────

  public shared ({ caller }) func addForumReply(postId : Text, text : Text) : async { #ok; #err : Text } {
    if (caller.isAnonymous()) { return #err("Not authenticated") };
    let trimmed = text.trim(#char ' ');
    if (trimmed.size() == 0) { return #err("Reply text is required") };
    if (trimmed.size() > 2000) { return #err("Reply too long (max 2000 chars)") };
    switch (forumPosts.get(postId)) {
      case (null) { return #err("Post not found") };
      case (?post) {
        let authorName = switch (userProfiles.get(caller)) {
          case (?p) { p.name };
          case (null) { caller.toText() };
        };
        let replyId = "reply-" # nextReplyId.toText();
        nextReplyId += 1;
        let reply : ForumReply = {
          id = replyId;
          author = caller;
          authorName;
          text = trimmed;
          createdAt = Time.now();
          var votes = List.empty<ForumVote>();
        };
        post.replies.add(reply);
        #ok;
      };
    };
  };

  // ─── Forum: votePost ────────────────────────────────────────────────────────

  public shared ({ caller }) func voteForumPost(postId : Text, vote : Int) : async { #ok; #err : Text } {
    if (caller.isAnonymous()) { return #err("Not authenticated") };
    if (vote != 1 and vote != -1) { return #err("Invalid vote value") };
    switch (forumPosts.get(postId)) {
      case (null) { return #err("Post not found") };
      case (?post) {
        applyVote(post.votes, caller, vote);
        #ok;
      };
    };
  };

  // ─── Forum: voteReply ───────────────────────────────────────────────────────

  public shared ({ caller }) func voteForumReply(postId : Text, replyId : Text, vote : Int) : async { #ok; #err : Text } {
    if (caller.isAnonymous()) { return #err("Not authenticated") };
    if (vote != 1 and vote != -1) { return #err("Invalid vote value") };
    switch (forumPosts.get(postId)) {
      case (null) { return #err("Post not found") };
      case (?post) {
        for (r in post.replies.values()) {
          if (r.id == replyId) {
            applyVote(r.votes, caller, vote);
            return #ok;
          };
        };
        return #err("Reply not found");
      };
    };
  };

  // ─── Forum: deletePost (admin only) ─────────────────────────────────────────

  public shared ({ caller }) func deleteForumPost(postId : Text) : async { #ok; #err : Text } {
    if (caller.isAnonymous()) { return #err("Not authenticated") };
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      return #err("Unauthorized: only admins can delete posts");
    };
    switch (forumPosts.get(postId)) {
      case (null) { #err("Post not found") };
      case (?_) {
        forumPosts.remove(postId);
        #ok;
      };
    };
  };

  // ── HTTP API: Types ──────────────────────────────────────────────────────────

  type HttpRequest = {
    method : Text;
    url : Text;
    headers : [(Text, Text)];
    body : Blob;
  };

  type HttpResponse = {
    status_code : Nat16;
    headers : [(Text, Text)];
    body : Blob;
  };

  // ── HTTP API: JSON helpers ───────────────────────────────────────────────────

  func jsonText(t : Text) : Text {
    let escaped = t.replace(#text "\\", "\\\\").replace(#text "\"", "\\\"");
    "\"" # escaped # "\"";
  };

  func jsonBool(b : Bool) : Text {
    if (b) { "true" } else { "false" };
  };

  func jsonNat(n : Nat) : Text {
    n.toText();
  };

  func jsonInt(i : Int) : Text {
    i.toText();
  };

  func jsonNull() : Text { "null" };

  func jsonArray(items : [Text]) : Text {
    "[" # items.vals().join(",") # "]";
  };

  func jsonObject(fields : [(Text, Text)]) : Text {
    let parts = fields.map(func((k, v) : (Text, Text)) : Text { "\"" # k # "\":" # v });
    "{" # parts.vals().join(",") # "}";
  };

  // ── HTTP API: URL parsing ────────────────────────────────────────────────────

  // Returns (path, queryString) split on '?'
  func splitUrl(url : Text) : (Text, Text) {
    let parts = url.split(#char '?');
    let partsArr = parts.toArray();
    if (partsArr.size() == 0) { return ("", "") };
    if (partsArr.size() == 1) { return (partsArr[0], "") };
    (partsArr[0], partsArr[1]);
  };

  // Extract value of a named query param from a query string like "a=1&b=2"
  func getQueryParam(queryString : Text, paramName : Text) : ?Text {
    let pairs = queryString.split(#char '&');
    for (pair in pairs) {
      let kv = pair.split(#char '=').toArray();
      if (kv.size() == 2 and kv[0] == paramName) {
        return ?kv[1];
      };
    };
    null;
  };

  // Extract value of a named request header (case-insensitive key match)
  func getHeaderValue(headers : [(Text, Text)], name : Text) : ?Text {
    let nameLower = name.toLower();
    for ((k, v) in headers.vals()) {
      if (k.toLower() == nameLower) { return ?v };
    };
    null;
  };

  // Extract API key from Authorization: Bearer <key> header, or null
  func getAuthBearerKey(headers : [(Text, Text)]) : ?Text {
    switch (getHeaderValue(headers, "authorization")) {
      case (null) { null };
      case (?hdr) {
        let prefix = "Bearer ";
        switch (hdr.stripStart(#text prefix)) {
          case (?key) { ?key };
          case (null) { null };
        };
      };
    };
  };

  // ── HTTP API: Response builders ──────────────────────────────────────────────

  func httpOk(body : Text) : HttpResponse {
    {
      status_code = 200;
      headers = [
        ("Content-Type", "application/json"),
        ("Access-Control-Allow-Origin", "*"),
        ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
        ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
        ("Access-Control-Expose-Headers", "x-hyvmind-revision"),
      ];
      body = body.encodeUtf8();
    };
  };

  func httpOkWithRevision(body : Text, revision : Nat) : HttpResponse {
    {
      status_code = 200;
      headers = [
        ("Content-Type", "application/json"),
        ("Access-Control-Allow-Origin", "*"),
        ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
        ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
        ("Access-Control-Expose-Headers", "x-hyvmind-revision"),
        ("x-hyvmind-revision", revision.toText()),
      ];
      body = body.encodeUtf8();
    };
  };

  func httpError(statusCode : Nat16, msg : Text) : HttpResponse {
    let body = jsonObject([("error", jsonText(msg))]);
    {
      status_code = statusCode;
      headers = [
        ("Content-Type", "application/json"),
        ("Access-Control-Allow-Origin", "*"),
      ];
      body = body.encodeUtf8();
    };
  };

  // ── HTTP API: Node / edge serializers ───────────────────────────────────────

  func serializeWeightedAttributes(attrs : [WeightedAttribute]) : Text {
    let attrJsons = attrs.map(func(attr : WeightedAttribute) : Text {
      let valuesJson = attr.weightedValues.map(func(wv : WeightedValue) : Text {
        jsonObject([("value", jsonText(wv.value)), ("weight", jsonNat(wv.weight))]);
      });
      jsonObject([("key", jsonText(attr.key)), ("weightedValues", jsonArray(valuesJson))]);
    });
    jsonArray(attrJsons);
  };

  func serializeSources(sources : [SourceRef]) : Text {
    let items = sources.map(func(s : SourceRef) : Text {
      jsonObject([("name", jsonText(s.name)), ("url", jsonText(s.url))])
    });
    jsonArray(items);
  };

  func serializeCuration(c : Curation) : Text {
    jsonObject([
      ("id", jsonText(c.id)),
      ("name", jsonText(c.name)),
      ("type", jsonText("curation")),
      ("creator", jsonText(c.creator.toText())),
      ("attributes", serializeWeightedAttributes(c.customAttributes)),
      ("sources", serializeSources(c.sources)),
      ("createdAt", jsonInt(c.timestamps.createdAt)),
    ]);
  };

  func serializeSwarm(s : Swarm) : Text {
    jsonObject([
      ("id", jsonText(s.id)),
      ("name", jsonText(s.name)),
      ("type", jsonText("swarm")),
      ("parentId", jsonText(s.parentCurationId)),
      ("tags", jsonArray(s.tags.map<Text, Text>(jsonText))),
      ("attributes", serializeWeightedAttributes(s.customAttributes)),
      ("sources", serializeSources(s.sources)),
      ("creator", jsonText(s.creator.toText())),
      ("createdAt", jsonInt(s.timestamps.createdAt)),
    ]);
  };

  func serializeLocation(l : Location) : Text {
    jsonObject([
      ("id", jsonText(l.id)),
      ("name", jsonText(l.title)),
      ("type", jsonText("location")),
      ("parentId", jsonText(l.parentSwarmId)),
      ("attributes", serializeWeightedAttributes(l.customAttributes)),
      ("sources", serializeSources(l.sources)),
      ("creator", jsonText(l.creator.toText())),
      ("createdAt", jsonInt(l.timestamps.createdAt)),
    ]);
  };

  func serializeLawToken(lt : LawToken) : Text {
    jsonObject([
      ("id", jsonText(lt.id)),
      ("name", jsonText(lt.tokenLabel)),
      ("type", jsonText("lawEntity")),
      ("parentId", jsonText(lt.parentLocationId)),
      ("attributes", serializeWeightedAttributes(lt.customAttributes)),
      ("sources", serializeSources(lt.sources)),
      ("creator", jsonText(lt.creator.toText())),
      ("createdAt", jsonInt(lt.timestamps.createdAt)),
    ]);
  };

  func serializeInterpToken(it : InterpretationToken) : Text {
    let latestContent = switch (it.contentVersions.size() > 0) {
      case (true) { it.contentVersions[it.contentVersions.size() - 1].content };
      case (false) { "" };
    };
    jsonObject([
      ("id", jsonText(it.id)),
      ("name", jsonText(it.title)),
      ("type", jsonText("interpEntity")),
      ("parentId", jsonText(it.parentLawTokenId)),
      ("content", jsonText(latestContent)),
      ("attributes", serializeWeightedAttributes(it.customAttributes)),
      ("sources", serializeSources(it.sources)),
      ("creator", jsonText(it.creator.toText())),
      ("createdAt", jsonInt(it.timestamps.createdAt)),
    ]);
  };

  func serializeEdge(e : GraphEdge) : Text {
    jsonObject([
      ("source", jsonText(e.source)),
      ("target", jsonText(e.target)),
      ("label", jsonText(e.edgeLabel)),
      ("bidirectional", jsonBool(e.directionality == #bidirectional)),
    ]);
  };

  // Increments and returns the next revision for a published graph.
  func bumpPublishedGraphRevision(id : Text) : Nat {
    let next = switch (publishedGraphRevisions.get(id)) {
      case (null) { 1 };
      case (?revision) { revision + 1 };
    };
    publishedGraphRevisions.add(id, next);
    next;
  };

  func serializeMeta(m : PublishedSourceGraphMeta) : Text {
    let meta = withCurrentAuthorNames(m);
    let authorNames = Map.empty<Principal, Text>();
    authorNames.add(meta.creator, meta.creatorName);
    for (ext in meta.extensionLog.vals()) {
      if (authorNames.get(ext.extendedBy) == null) {
        authorNames.add(ext.extendedBy, ext.extendedByName);
      };
    };
    let extEntries = List.empty<Text>();
    for (ext in meta.extensionLog.vals()) {
      extEntries.add(jsonObject([
        ("extendedAt", jsonInt(ext.extendedAt)),
        ("extendedBy", jsonText(ext.extendedBy.toText())),
        ("extendedByName", jsonText(ext.extendedByName)),
        ("addedNodes", jsonNat(ext.addedNodes)),
        ("addedEdges", jsonNat(ext.addedEdges)),
        ("addedHierarchyEdges", jsonNat(ext.addedHierarchyEdges)),
        ("addedAttributes", jsonNat(ext.addedAttributes)),
        ("addedSources", switch (ext.addedSources) { case (null) { jsonNull() }; case (?n) { jsonNat(n) } }),
        ("comment", jsonText(ext.comment)),
        ("baseExtensionIndex", switch (ext.baseExtensionIndex) { case (null) { jsonNull() }; case (?n) { jsonNat(n) } }),
      ]));
    };
    let authorEntries = List.empty<Text>();
    for ((principal, name) in authorNames.entries()) {
      let trustBalance = switch (trustScores.get(principal)) {
        case (null) { 0 };
        case (?b) { b };
      };
      let _whole = trustBalance / TRUST_DECIMALS;
      let _frac = Int.abs(trustBalance % TRUST_DECIMALS);
      let _fracStr = _frac.toText();
      var _padded = _whole.toText() # ".";
      var _i = _fracStr.size();
      while (_i < 7) { _padded #= "0"; _i += 1; };
      _padded #= _fracStr;
      authorEntries.add(jsonObject([
        ("principal", jsonText(principal.toText())),
        ("name", jsonText(name)),
        ("trustScore", _padded),
        ("profileUrl", switch (userProfiles.get(principal)) {
          case (null) { jsonNull() };
          case (?p) { switch (p.socialUrl) { case (null) { jsonNull() }; case (?url) { jsonText(url) } } };
        }),
        ("affiliation", switch (userProfileExtras.get(principal)) {
          case (null) { jsonNull() };
          case (?e) { switch (e.affiliation) { case (null) { jsonNull() }; case (?a) { jsonText(a) } } };
        }),
        ("identifier", switch (userProfileExtras.get(principal)) {
          case (null) { jsonNull() };
          case (?e) { switch (e.identifier) { case (null) { jsonNull() }; case (?i) { jsonText(i) } } };
        }),
      ]));
    };
    jsonObject([
      ("id", jsonText(m.id)),
      ("name", jsonText(m.name)),
      ("creator", jsonText(m.creator.toText())),
      ("creatorName", jsonText(meta.creatorName)),
      ("publishedAt", jsonInt(m.publishedAt)),
      ("nodeCount", jsonNat(m.nodeCount)),
      ("edgeCount", jsonNat(m.edgeCount)),
      ("hierarchyEdgeCount", jsonNat(m.hierarchyEdgeCount)),
      ("attributeCount", jsonNat(m.attributeCount)),
      ("sourcesCount", jsonNat(m.sourcesCount.get(0))),
      ("revision", jsonNat(switch (publishedGraphRevisions.get(m.id)) {
        case (null) { 0 };
        case (?revision) { revision };
      })),
      ("xyzWriteCount", jsonNat(switch (xyzWriteOrigins.get(m.id)) {
        case (null) { 0 };
        case (?entries) { entries.size() };
      })),
      ("extensions", jsonArray(extEntries.toArray())),
      ("authorDetails", jsonArray(authorEntries.toArray())),
      ("comment", jsonText(m.comment)),
    ]);
  };

  // ── HTTP API: graph data lookup ──────────────────────────────────────────────

  func lookupPublishedGraph(publishedId : Text) : ?GraphData {
    collectPublishedGraphData(publishedId)
  };

  // ── HTTP API: endpoint handlers ──────────────────────────────────────────────

  func handleGetAllGraphs() : HttpResponse {
    let metaJsons = publishedSourceGraphs.values().map(serializeMeta).toArray();
    httpOk(jsonArray(metaJsons));
  };

  func handleGetGraph(graphId : Text) : HttpResponse {
    switch (lookupPublishedGraph(graphId)) {
      case (null) { httpError(404, "Graph not found") };
      case (?data) {
        let body = jsonObject([
          ("curations", jsonArray(data.curations.map<Curation, Text>(serializeCuration))),
          ("swarms", jsonArray(data.swarms.map<Swarm, Text>(serializeSwarm))),
          ("locations", jsonArray(data.locations.map<Location, Text>(serializeLocation))),
          ("lawTokens", jsonArray(data.lawTokens.map<LawToken, Text>(serializeLawToken))),
          ("interpretationTokens", jsonArray(data.interpretationTokens.map<InterpretationToken, Text>(serializeInterpToken))),
          ("edges", jsonArray(data.edges.map<GraphEdge, Text>(serializeEdge))),
          ("revision", jsonNat(xyzRevisionOf(graphId))),
        ]);
        httpOkWithRevision(body, xyzRevisionOf(graphId));
      };
    };
  };

  func handleGetNodes(graphId : Text) : HttpResponse {
    switch (lookupPublishedGraph(graphId)) {
      case (null) { httpError(404, "Graph not found") };
      case (?data) {
        let nodes = List.empty<Text>();
        for (c in data.curations.vals()) { nodes.add(serializeCuration(c)) };
        for (s in data.swarms.vals()) { nodes.add(serializeSwarm(s)) };
        for (l in data.locations.vals()) { nodes.add(serializeLocation(l)) };
        for (lt in data.lawTokens.vals()) { nodes.add(serializeLawToken(lt)) };
        for (it in data.interpretationTokens.vals()) { nodes.add(serializeInterpToken(it)) };
        httpOkWithRevision(jsonArray(nodes.toArray()), xyzRevisionOf(graphId));
      };
    };
  };

  func handleGetEdges(graphId : Text) : HttpResponse {
    switch (lookupPublishedGraph(graphId)) {
      case (null) { httpError(404, "Graph not found") };
      case (?data) {
        httpOkWithRevision(jsonArray(data.edges.map<GraphEdge, Text>(serializeEdge)), xyzRevisionOf(graphId));
      };
    };
  };

  // Aggregate graphite weights by node for a graph name. Each node's total is the
  // sum over its graffiti links; each link carries the graffiti id + text.
  func voxelWeightsByNode(name : Text) : [VoxelNodeWeight] {
    switch (voxelWorldWeights.get(name)) {
      case (null) { [] };
      case (?wm) {
        let edits = voxelWorldEdits.get(name);
        let byNode = Map.empty<Text, Map.Map<Text, { text : Text; weight : Nat }>>();
        for ((key, weight) in wm.entries()) {
          let parts = key.split(#text VOXEL_WEIGHT_SEP).toArray();
          if (parts.size() >= 2) {
            let gid = parts[0];
            let nid = parts[1];
            let text = switch (edits) {
              case (null) { "" };
              case (?we) {
                switch (we.graffiti.get(gid)) {
                  case (null) { "" };
                  case (?g) { g.text };
                };
              };
            };
            let cur = switch (byNode.get(nid)) {
              case (?m) { m };
              case (null) { Map.empty<Text, { text : Text; weight : Nat }>() };
            };
            cur.add(gid, { text; weight });
            byNode.add(nid, cur);
          };
        };
        let items = List.empty<VoxelNodeWeight>();
        for ((nid, links) in byNode.entries()) {
          var total : Nat = 0;
          let gArr = List.empty<{ id : Text; text : Text; weight : Nat }>();
          for ((gid, l) in links.entries()) {
            total += l.weight;
            gArr.add({ id = gid; text = l.text; weight = l.weight });
          };
          items.add({ nodeId = nid; weight = total; graffiti = gArr.toArray() });
        };
        items.toArray();
      };
    };
  };

  func handleGetWeights(graphId : Text) : HttpResponse {
    switch (publishedSourceGraphs.get(graphId)) {
      case (null) { httpError(404, "Graph not found") };
      case (?meta) {
        let items = voxelWeightsByNode(meta.name);
        let jsons = items.map(func(w : VoxelNodeWeight) : Text {
          let gJsons = w.graffiti.map(func(g : { id : Text; text : Text; weight : Nat }) : Text {
            jsonObject([("id", jsonText(g.id)), ("text", jsonText(g.text)), ("weight", jsonNat(g.weight))]);
          });
          jsonObject([
            ("nodeId", jsonText(w.nodeId)),
            ("weight", jsonNat(w.weight)),
            ("graffiti", jsonArray(gJsons)),
          ]);
        });
        httpOkWithRevision(jsonArray(jsons), xyzRevisionOf(graphId));
      };
    };
  };

  func handleGetTools() : HttpResponse {
    let tools = [
      jsonObject([
        ("name", jsonText("get_all_graphs")),
        ("description", jsonText("List all published knowledge graphs with metadata")),
        ("inputSchema", jsonObject([("type", jsonText("object")), ("properties", "{}"), ("required", "[]")])),
      ]),
      jsonObject([
        ("name", jsonText("get_graph_data")),
        ("description", jsonText("Get full graph data (nodes and edges) for a specific published graph")),
        ("inputSchema", jsonObject([
          ("type", jsonText("object")),
          ("properties", jsonObject([("graph_id", jsonObject([("type", jsonText("string")), ("description", jsonText("The published graph ID"))]))])),
          ("required", jsonArray([jsonText("graph_id")])),
        ])),
      ]),
      jsonObject([
        ("name", jsonText("get_graph_nodes")),
        ("description", jsonText("Get all nodes in a specific published graph")),
        ("inputSchema", jsonObject([
          ("type", jsonText("object")),
          ("properties", jsonObject([("graph_id", jsonObject([("type", jsonText("string")), ("description", jsonText("The published graph ID"))]))])),
          ("required", jsonArray([jsonText("graph_id")])),
        ])),
      ]),
      jsonObject([
        ("name", jsonText("get_graph_edges")),
        ("description", jsonText("Get all edges in a specific published graph")),
        ("inputSchema", jsonObject([
          ("type", jsonText("object")),
          ("properties", jsonObject([("graph_id", jsonObject([("type", jsonText("string")), ("description", jsonText("The published graph ID"))]))])),
          ("required", jsonArray([jsonText("graph_id")])),
        ])),
      ]),
    ];
    httpOk(jsonObject([("tools", jsonArray(tools))]));
  };

  // ── HTTP API: MCP JSON-RPC helpers ──────────────────────────────────────────

  // Build a JSON-RPC 2.0 success response
  func mcpSuccess(id : Text, result : Text) : HttpResponse {
    let body = "{\"jsonrpc\":\"2.0\",\"id\":" # id # ",\"result\":" # result # "}";
    {
      status_code = 200;
      headers = [
        ("Content-Type", "application/json"),
        ("Access-Control-Allow-Origin", "*"),
        ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
        ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
      ];
      body = body.encodeUtf8();
    };
  };

  // Build a JSON-RPC 2.0 error response
  func mcpError(id : Text, code : Int, msg : Text) : HttpResponse {
    let body = "{\"jsonrpc\":\"2.0\",\"id\":" # id # ",\"error\":{\"code\":" # code.toText() # ",\"message\":" # jsonText(msg) # "}}";
    {
      status_code = 200;
      headers = [
        ("Content-Type", "application/json"),
        ("Access-Control-Allow-Origin", "*"),
        ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
        ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
      ];
      body = body.encodeUtf8();
    };
  };

  // Extract a JSON string value for a top-level key (naïve but sufficient for
  // well-formed MCP messages where values are simple quoted strings).
  // Returns null when the key is absent or its value is not a quoted string.
  func extractJsonStringField(json : Text, key : Text) : ?Text {
    let needle = "\"" # key # "\"";
    let parts = json.split(#text needle).toArray();
    if (parts.size() < 2) { return null };
    let rest = parts[1];
    // Skip leading whitespace and the ':' separator to find the value
    let restChars = rest.chars().toArray();
    var idx = 0;
    while (idx < restChars.size() and (restChars[idx] == ' ' or restChars[idx] == ':' or restChars[idx] == '\t')) {
      idx += 1;
    };
    // Expect an opening quote char (use Char.fromNat32 for double-quote = 34)
    let dq : Char = Char.fromNat32(34);
    if (idx >= restChars.size() or not (restChars[idx] == dq)) { return null };
    idx += 1;
    // Collect until next unescaped closing quote
    var result = "";
    var stop = false;
    while (idx < restChars.size() and not stop) {
      let c = restChars[idx];
      if (c == dq) {
        stop := true;
      } else if (c == '\\' and idx + 1 < restChars.size()) {
        result := result # Text.fromChar(restChars[idx + 1]);
        idx += 2;
      } else {
        result := result # Text.fromChar(c);
        idx += 1;
      };
    };
    if (stop) { ?result } else { null };
  };

  // MCP tools list (shared between tools/list and initialize capabilities)
  func mcpToolsList() : Text {
    let tools = [
      jsonObject([
        ("name", jsonText("get_all_graphs")),
        ("description", jsonText("List all published knowledge graphs with metadata (id, name, creator, node/edge counts)")),
        ("inputSchema", jsonObject([("type", jsonText("object")), ("properties", jsonObject([])), ("required", jsonArray([]))])),
      ]),
      jsonObject([
        ("name", jsonText("get_graph")),
        ("description", jsonText("Get full graph data (curations, swarms, locations, law entities, interpretation entities, and edges) for a specific published graph")),
        ("inputSchema", jsonObject([
          ("type", jsonText("object")),
          ("properties", jsonObject([("graph_id", jsonObject([("type", jsonText("string")), ("description", jsonText("The published graph ID returned by get_all_graphs"))]))])),
          ("required", jsonArray([jsonText("graph_id")])),
        ])),
      ]),
    ];
    jsonArray(tools);
  };

  // Handle a single MCP JSON-RPC request body (already decoded to Text)
  func handleMcpBody(body : Text) : HttpResponse {
    // Extract id field (may be number or string – capture raw token)
    let idRaw : Text = switch (extractJsonStringField(body, "id")) {
      case (?s) { "\"" # s # "\"" };
      case (null) { "null" };
    };

    let method : Text = switch (extractJsonStringField(body, "method")) {
      case (?m) { m };
      case (null) { return mcpError(idRaw, -32600, "Invalid Request: missing method") };
    };

    if (method == "initialize") {
      let result = jsonObject([
        ("protocolVersion", jsonText("2024-11-05")),
        ("capabilities", jsonObject([("tools", jsonObject([("listChanged", jsonBool(false))]))])),
        ("serverInfo", jsonObject([("name", jsonText("hyvmind")), ("version", jsonText("1.0"))])),
      ]);
      mcpSuccess(idRaw, result);
    } else if (method == "tools/list") {
      let result = jsonObject([("tools", mcpToolsList())]);
      mcpSuccess(idRaw, result);
    } else if (method == "tools/call") {
      // Extract tool name from params.name
      let toolName : Text = switch (extractJsonStringField(body, "name")) {
        case (?n) { n };
        case (null) { return mcpError(idRaw, -32602, "Invalid params: missing tool name") };
      };
      if (toolName == "get_all_graphs") {
        let metaJsons = publishedSourceGraphs.values().map(serializeMeta).toArray();
        let content = jsonArray([jsonObject([("type", jsonText("text")), ("text", jsonText(jsonArray(metaJsons)))])]);
        mcpSuccess(idRaw, jsonObject([("content", content)]));
      } else if (toolName == "get_graph") {
        let graphId : Text = switch (extractJsonStringField(body, "graph_id")) {
          case (?g) { g };
          case (null) { return mcpError(idRaw, -32602, "Invalid params: missing graph_id") };
        };
        switch (lookupPublishedGraph(graphId)) {
          case (null) { mcpError(idRaw, -32602, "Graph not found: " # graphId) };
          case (?data) {
            let graphJson = jsonObject([
              ("curations", jsonArray(data.curations.map<Curation, Text>(serializeCuration))),
              ("swarms", jsonArray(data.swarms.map<Swarm, Text>(serializeSwarm))),
              ("locations", jsonArray(data.locations.map<Location, Text>(serializeLocation))),
              ("lawTokens", jsonArray(data.lawTokens.map<LawToken, Text>(serializeLawToken))),
              ("interpretationTokens", jsonArray(data.interpretationTokens.map<InterpretationToken, Text>(serializeInterpToken))),
              ("edges", jsonArray(data.edges.map<GraphEdge, Text>(serializeEdge))),
            ]);
            let content = jsonArray([jsonObject([("type", jsonText("text")), ("text", jsonText(graphJson))])]);
            mcpSuccess(idRaw, jsonObject([("content", content)]));
          };
        };
      } else {
        mcpError(idRaw, -32601, "Tool not found: " # toolName);
      };
    } else if (method == "notifications/initialized") {
      // Notification — no response needed but return 200 with empty result
      mcpSuccess(idRaw, "{}");
    } else {
      mcpError(idRaw, -32601, "Method not found: " # method);
    };
  };

  // ── HTTP API: http_request (public query — required for IC HTTP interface) ───

  public query func http_request(req : HttpRequest) : async HttpResponse {
    let (path, queryString) = splitUrl(req.url);
    ignore queryString;

    // Handle CORS preflight requests
    if (req.method == "OPTIONS") {
      return {
        status_code = 204;
        headers = [
          ("Access-Control-Allow-Origin", "*"),
          ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
          ("Access-Control-Allow-Headers", "Content-Type, Authorization"),
          ("Access-Control-Max-Age", "86400"),
        ];
        body = Blob.fromArray([]);
      };
    };

    // Route
    if (path == "/mcp") {
      // MCP JSON-RPC 2.0 endpoint
      switch (req.body.decodeUtf8()) {
        case (null) { httpError(400, "Invalid request body: not valid UTF-8") };
        case (?bodyText) { handleMcpBody(bodyText) };
      };
    } else if (path == "/api/tools") {
      handleGetTools();
    } else if (path == "/api/graphs") {
      handleGetAllGraphs();
    } else if (path.startsWith(#text "/api/graphs/")) {
      let graphId = switch (path.stripStart(#text "/api/graphs/")) {
        case (?id) { id };
        case (null) { return httpError(400, "Missing graph ID") };
      };
      handleGetGraph(graphId);
    } else if (path.startsWith(#text "/api/nodes/")) {
      let graphId = switch (path.stripStart(#text "/api/nodes/")) {
        case (?id) { id };
        case (null) { return httpError(400, "Missing graph ID") };
      };
      handleGetNodes(graphId);
    } else if (path.startsWith(#text "/api/edges/")) {
      let graphId = switch (path.stripStart(#text "/api/edges/")) {
        case (?id) { id };
        case (null) { return httpError(400, "Missing graph ID") };
      };
      handleGetEdges(graphId);
    } else if (path.startsWith(#text "/api/weights/")) {
      let graphId = switch (path.stripStart(#text "/api/weights/")) {
        case (?id) { id };
        case (null) { return httpError(400, "Missing graph ID") };
      };
      handleGetWeights(graphId);
    } else {
      httpError(404, "Not found");
    };
  };

  // ── HTTP API: track_api_request — update call for per-key rate limiting ─────
  // Called by the HTTP gateway on each request to increment the per-key rate counter.

  public shared func track_api_request(apiKey : Text) : async () {
    let now = Time.now();
    let windowStart = switch (apiRateLimitWindowStarts.get(apiKey)) {
      case (?w) { w };
      case (null) { 0 };
    };
    if (now - windowStart > 60_000_000_000) {
      apiRateLimitCounts.add(apiKey, 1);
      apiRateLimitWindowStarts.add(apiKey, now);
    } else {
      let current = switch (apiRateLimitCounts.get(apiKey)) {
        case (?c) { c };
        case (null) { 0 };
      };
      apiRateLimitCounts.add(apiKey, current + 1);
    };
  };

  // ── HTTP API: Candid functions for per-user API key management ──────────────

  // Generate (or regenerate) an API key for the calling user
  public shared ({ caller }) func generateApiKey() : async Text {
    if (caller.isAnonymous()) { Runtime.trap("Unauthorized: must be logged in") };
    // Remove old key from reverse map if one exists
    switch (apiKeysByPrincipal.get(caller)) {
      case (?oldKey) { principalByApiKey.remove(oldKey) };
      case (null) {};
    };
    let newKey = "hvm-" # caller.hash().toText() # "-" # Time.now().toText();
    apiKeysByPrincipal.add(caller, newKey);
    principalByApiKey.add(newKey, caller);
    newKey;
  };

  // Returns the calling user's current API key, or null if none generated yet
  public query ({ caller }) func getMyApiKey() : async ?Text {
    if (caller.isAnonymous()) { return null };
    apiKeysByPrincipal.get(caller);
  };

  // Revoke the calling user's API key
  public shared ({ caller }) func revokeApiKey() : async () {
    switch (apiKeysByPrincipal.get(caller)) {
      case (?key) {
        principalByApiKey.remove(key);
        apiKeysByPrincipal.remove(caller);
        apiRateLimitCounts.remove(key);
        apiRateLimitWindowStarts.remove(key);
      };
      case (null) {};
    };
  };

  // ── Telegram Bridge ──────────────────────────────────────────────────────────

  // Derive a fixed 32-byte obfuscation secret from the UTF-8 bytes of "telegram_config_v1"
  func deriveSecret() : Blob {
    let base = "telegram_config_v1".encodeUtf8().toArray();
    let len = base.size();
    let result = Array.tabulate(32, func(i : Nat) : Nat8 {
      let a = base[i % len];
      let b = base[(i + 1) % len];
      a ^ b;
    });
    Blob.fromArray(result);
  };

  // XOR each byte of data with repeating secret bytes — symmetric, so decrypt == encrypt
  func xorEncrypt(data : Blob, secret : Blob) : Blob {
    let dataBytes = data.toArray();
    let secretBytes = secret.toArray();
    let secretLen = secretBytes.size();
    if (secretLen == 0) { return data };
    let result = Array.tabulate(dataBytes.size(), func(i : Nat) : Nat8 {
      dataBytes[i] ^ secretBytes[i % secretLen];
    });
    Blob.fromArray(result);
  };

  func xorDecrypt(encrypted : Blob, secret : Blob) : Blob {
    xorEncrypt(encrypted, secret);
  };

  // Admin-only: store encrypted Telegram credentials. Pass empty strings to clear.
  public shared ({ caller }) func setTelegramConfig(botToken : Text, chatId : Text) : async { #ok; #err : Text } {
    if (not AccessControl.hasPermission(accessControlState, caller, #admin)) {
      return #err("Not authorized: admin only");
    };
    // Clear config if both are empty
    if (botToken == "" and chatId == "") {
      telegramConfig := null;
      return #ok;
    };
    let secret = deriveSecret();
    let now64 = Nat64.fromNat(Int.abs(Time.now()));
    switch (telegramConfig) {
      case (null) {
        // Fresh config — both fields required if neither is empty; store whatever is provided
        let encToken = if (botToken != "") { xorEncrypt(botToken.encodeUtf8(), secret) } else { Blob.fromArray([]) };
        let encChat  = if (chatId  != "") { xorEncrypt(chatId.encodeUtf8(),   secret) } else { Blob.fromArray([]) };
        telegramConfig := ?{
          encryptedBotToken = encToken;
          encryptedChatId   = encChat;
          updatedAt = now64;
          updatedBy = caller;
        };
      };
      case (?existing) {
        // Partial update: preserve existing value when new value is empty
        let encToken = if (botToken != "") { xorEncrypt(botToken.encodeUtf8(), secret) } else { existing.encryptedBotToken };
        let encChat  = if (chatId  != "") { xorEncrypt(chatId.encodeUtf8(),   secret) } else { existing.encryptedChatId };
        telegramConfig := ?{
          encryptedBotToken = encToken;
          encryptedChatId   = encChat;
          updatedAt = now64;
          updatedBy = caller;
        };
      };
    };
    #ok;
  };

  // Any authenticated user can retrieve the decrypted config
  public shared ({ caller }) func getTelegramConfig() : async ?{ botToken : Text; chatId : Text } {
    if (caller.isAnonymous()) { return null };
    switch (telegramConfig) {
      case (null) { null };
      case (?config) {
        let secret = deriveSecret();
        let botTokenBlob = xorDecrypt(config.encryptedBotToken, secret);
        let chatIdBlob   = xorDecrypt(config.encryptedChatId,   secret);
        let botToken = switch (botTokenBlob.decodeUtf8()) {
          case (?t) { t };
          case (null) { "" };
        };
        let chatId = switch (chatIdBlob.decodeUtf8()) {
          case (?t) { t };
          case (null) { "" };
        };
        ?{ botToken; chatId };
      };
    };
  };

  // Quick boolean check — available to all callers
  public query func hasTelegramConfig() : async Bool {
    telegramConfig != null;
  };

  // Status check with masked info — available to all callers
  public query func getTelegramConfigStatus() : async {
    hasToken : Bool;
    hasChatId : Bool;
    updatedAt : ?Nat64;
    updatedBy : ?Text;
  } {
    switch (telegramConfig) {
      case (null) {
        { hasToken = false; hasChatId = false; updatedAt = null; updatedBy = null };
      };
      case (?config) {
        {
          hasToken  = config.encryptedBotToken.size() > 0;
          hasChatId = config.encryptedChatId.size() > 0;
          updatedAt = ?config.updatedAt;
          updatedBy = ?config.updatedBy.toText();
        };
      };
    };
  };

  // ── Blog: password gate + content registry ───────────────────────────────────
  //
  // The blog password is stored as salt + SHA-256(salt ++ password) (digest computed
  // client-side and sent to the backend for comparison). An admin-recovery IBE
  // ciphertext (vetKeys, encrypted to the admin principal) is stored at rest but is
  // not part of the gate. Blog HTML/banner bytes are stored on-chain; they are served
  // only to callers who present the correct password digest (enforced in
  // `getBlogPosts`/`getBlogPostContent`).

  // vetKD management-canister interface (aaaaa-aa)
  let managementCanister : actor {
    vetkd_public_key : ({
      canister_id : ?Principal;
      context : Blob;
      key_id : { curve : { #bls12_381_g2 }; name : Text };
    }) -> async ({ public_key : Blob });
    vetkd_derive_key : ({
      input : Blob;
      context : Blob;
      transport_public_key : Blob;
      key_id : { curve : { #bls12_381_g2 }; name : Text };
    }) -> async ({ encrypted_key : Blob });
  } = actor "aaaaa-aa";

  let blogVetkdContext : Blob = "hyvmind_blog_pw_v1".encodeUtf8();

  // "test_key_1" works on local + mainnet for development; "key_1" for production.
  // vetkd_derive_key with key_1 costs ~26B cycles (10B for test_key_1).
  func blogVetkdKeyId() : { curve : { #bls12_381_g2 }; name : Text } {
    { curve = #bls12_381_g2; name = "test_key_1" }
  };

  // Free (no cycles): the canister-level vetKD public key for the blog context.
  public shared func getBlogPasswordPublicKey() : async Blob {
    let response = await managementCanister.vetkd_public_key({
      canister_id = null;
      context = blogVetkdContext;
      key_id = blogVetkdKeyId();
    });
    response.public_key;
  };

  // Admin-only recovery: derive the blog vetKey encrypted under a transport key.
  public shared ({ caller }) func deriveBlogPasswordVetKey(transportPublicKey : Blob) : async { #ok : Blob; #err : Text } {
    if (not AccessControl.hasPermission(accessControlState, caller, #admin)) {
      return #err("Not authorized: admin only");
    };
    switch (blogPasswordConfig) {
      case (null) { return #err("No blog password configured") };
      case (?config) {
        if (config.updatedBy != caller) {
          return #err("Only the admin who set the password may recover it");
        };
        try {
          let response = await (with cycles = 10_000_000_000) managementCanister.vetkd_derive_key({
            input = caller.toBlob();
            context = blogVetkdContext;
            transport_public_key = transportPublicKey;
            key_id = blogVetkdKeyId();
          });
          #ok(response.encrypted_key);
        } catch (e : Error.Error) {
          #err(e.message());
        };
      };
    };
  };

  // Admin-only: set or override the blog password. `salt`/`hash` come from the
  // client (salt = random 16 bytes; hash = SHA-256(salt ++ password)). `ciphertext`
  // is an admin-recovery IBE ciphertext of the plaintext password (optional; may be
  // an empty blob if not using vetKeys recovery).
  public shared ({ caller }) func setBlogPassword(salt : Blob, hash : Blob, ciphertext : Blob) : async { #ok; #err : Text } {
    if (not AccessControl.hasPermission(accessControlState, caller, #admin)) {
      return #err("Not authorized: admin only");
    };
    if (salt.size() == 0 or salt.size() > 64) {
      return #err("Salt must be 1-64 bytes");
    };
    if (hash.size() != 32) {
      return #err("Hash must be 32 bytes (SHA-256 digest)");
    };
    if (ciphertext.size() > 4096) {
      return #err("Recovery ciphertext too large (max 4KB)");
    };
    blogPasswordConfig := ?{
      salt;
      hash;
      ciphertext;
      updatedAt = Nat64.fromNat(Int.abs(Time.now()));
      updatedBy = caller;
    };
    #ok;
  };

  // Admin-only: remove the blog password gate.
  public shared ({ caller }) func clearBlogPassword() : async { #ok; #err : Text } {
    if (not AccessControl.hasPermission(accessControlState, caller, #admin)) {
      return #err("Not authorized: admin only");
    };
    blogPasswordConfig := null;
    #ok;
  };

  // Public query: whether a password gate is configured, plus the salt/hash for
  // client-side verification and the ciphertext for admin recovery. Reveals no
  // plaintext; a preimage of SHA-256 is infeasible, so exposing salt/hash is safe.
  public query func getBlogPasswordConfig() : async ?BlogPasswordConfig {
    blogPasswordConfig;
  };

  // Admin-only: upsert a single blog post with its content. `id` is the url-safe
  // slug. The HTML body and optional banner are stored on-chain. Passing an empty
  // `html` deletes the post with that id.
  public shared ({ caller }) func setBlogPost(meta : BlogPostMeta, html : Blob, banner : ?Blob) : async { #ok; #err : Text } {
    if (not AccessControl.hasPermission(accessControlState, caller, #admin)) {
      return #err("Not authorized: admin only");
    };
    if (meta.id == "" or meta.title == "") {
      return #err("Invalid post metadata");
    };
    if (html.size() == 0) {
      // Delete the post
      blogPosts := blogPosts.filter(func(p : BlogPostRecord) : Bool { p.meta.id != meta.id });
      return #ok;
    };
    if (html.size() > 2_000_000) {
      return #err("HTML too large (max 2MB)");
    };
    switch (banner) {
      case (?b) { if (b.size() > 2_000_000) { return #err("Banner too large (max 2MB)") } };
      case (null) {};
    };
    blogPosts := blogPosts
      .filter(func(p : BlogPostRecord) : Bool { p.meta.id != meta.id })
      .concat([{ meta; html; banner }]);
    #ok;
  };

  // Public (password-gated): returns blog post metadata ONLY when the supplied
  // digest matches the configured password. A shared (update) method so the check
  // cannot be bypassed via a public query — callers without the correct digest get [].
  public shared func getBlogPosts(passwordDigest : Blob) : async [BlogPostMeta] {
    switch (blogPasswordConfig) {
      case (null) { blogPosts.map(func(p : BlogPostRecord) : BlogPostMeta { p.meta }) };
      case (?config) {
        if (passwordDigest.size() == 32 and Blob.equal(passwordDigest, config.hash)) {
          blogPosts.map(func(p : BlogPostRecord) : BlogPostMeta { p.meta });
        } else { [] };
      };
    };
  };

  // Public (password-gated): returns a single post's on-chain content (HTML + banner).
  public shared func getBlogPostContent(postId : Text, passwordDigest : Blob) : async ?BlogPostContent {
    let authorized = switch (blogPasswordConfig) {
      case (null) { true };
      case (?config) { passwordDigest.size() == 32 and Blob.equal(passwordDigest, config.hash) };
    };
    if (not authorized) { return null };
    for (p in blogPosts.vals()) {
      if (p.meta.id == postId) { return ?{ html = p.html; banner = p.banner } };
    };
    null;
  };

  public query func icChallengeNonce() : async Text {
    "ic-gateway-challenge-18a800cbf63cf59f";
  };

  public shared (msg) func submitTutorialQuestion(
    name : Text,
    question : Text,
    contact : ?Text,
  ) : async () {
    tutorialQuestions := tutorialQuestions.concat([{
      name;
      question;
      contact;
      submittedAt = Time.now();
    }]);
  };

  public query (msg) func getTutorialQuestions() : async [TutorialQuestion] {
    if (not AccessControl.isAdmin(accessControlState, msg.caller)) {
      Runtime.trap("Unauthorized: Only admins can view tutorial questions");
    };
    tutorialQuestions;
  };

  public shared ({ caller }) func resetAllData() : async () {
    if (not AccessControl.hasPermission(accessControlState, caller, #admin)) {
      Runtime.trap("Unauthorized: Only admins can reset data");
    };
    curationMap := Map.empty<NodeId, Curation>();
    swarmMap := Map.empty<NodeId, Swarm>();
    locationMap := Map.empty<NodeId, Location>();
    lawTokenMap := Map.empty<NodeId, LawToken>();
    interpretationTokenMap := Map.empty<NodeId, InterpretationToken>();
    archivedNodes := Map.empty<NodeId, ()>();
    sourceEdges := Map.empty<NodeId, List.List<SourceGraphEdge>>();
    publishedSourceGraphs := Map.empty<Text, PublishedSourceGraphMeta>();
    publishedGraphRevisions := Map.empty<Text, Nat>();
    curationToPublishedGraphId := Map.empty<NodeId, Text>();
    chatChannels := Map.empty<Text, ChatChannel>();
    forumPosts := Map.empty<Text, ForumPost>();
    nextForumId := 0;
    nextReplyId := 0;
    telegramConfig := null;
    blogPasswordConfig := null;
    blogPosts := [];
    apiKeysByPrincipal := Map.empty<Principal, Text>();
    principalByApiKey := Map.empty<Text, Principal>();
    apiRateLimitCounts := Map.empty<Text, Nat>();
    apiRateLimitWindowStarts := Map.empty<Text, Int>();
    pendingPluginBindings := Map.empty<Principal, List.List<Principal>>();
    pluginBindings := Map.empty<Principal, Principal>();
    notesImports := Map.empty<Principal, Text>();
    linkCodes := Map.empty<Text, LinkCode>();
    linksByApp := Map.empty<Principal, PrincipalLink>();
    xyzToApp := Map.empty<Principal, Principal>();
    linkOps := Map.empty<Principal, Bool>();
    xyzWrites := Map.empty<Text, XyzWriteRecord>();
    xyzWriteOrigins := Map.empty<Text, [XyzOriginEntry]>();
    lastXyzPreviewAt := Map.empty<Principal, Int>();
    trustScores := Map.empty<Principal, TrustScore>();
    buzzTransactions := Map.empty<Principal, List.List<BuzzTransaction>>();
    graphSavers := Map.empty<Text, List.List<Principal>>();
    publishedNodeContributions := Map.empty<Text, Map.Map<NodeId, NodeContribution>>();
    trustTransactions := Map.empty<Principal, List.List<TrustTransaction>>();
  };
};
