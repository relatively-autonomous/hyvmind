import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Text "mo:core/Text";

type OldExtensionEntry = {
  extendedAt : Int;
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

type NewExtensionEntry = {
  extendedAt : Int;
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

type OldPublishedSourceGraphMeta = {
  id : Text;
  name : Text;
  creator : Principal;
  creatorName : Text;
  publishedAt : Int;
  nodeCount : Nat;
  edgeCount : Nat;
  hierarchyEdgeCount : Nat;
  attributeCount : Nat;
  sourcesCount : ?Nat;
  extensionLog : [OldExtensionEntry];
  artworkDataUrl : ?Text;
  terrainParams : ?Text;
  authors : [Text];
  comment : Text;
};

type NewPublishedSourceGraphMeta = {
  id : Text;
  name : Text;
  creator : Principal;
  creatorName : Text;
  publishedAt : Int;
  nodeCount : Nat;
  edgeCount : Nat;
  hierarchyEdgeCount : Nat;
  attributeCount : Nat;
  sourcesCount : ?Nat;
  extensionLog : [NewExtensionEntry];
  artworkDataUrl : ?Text;
  terrainParams : ?Text;
  authors : [Text];
  comment : Text;
};

func migration(old : {
  var publishedSourceGraphs : Map.Map<Text, OldPublishedSourceGraphMeta>;
}) : {
  var publishedSourceGraphs : Map.Map<Text, NewPublishedSourceGraphMeta>;
} {
  // Migrate publishedSourceGraphs (add empty comments)
  let migratedGraphs = Map.empty<Text, NewPublishedSourceGraphMeta>();
  for ((pid, meta) in old.publishedSourceGraphs.entries()) {
    let newExtLog = meta.extensionLog.map(func(ext : OldExtensionEntry) : NewExtensionEntry {
      {
        extendedAt = ext.extendedAt;
        extendedBy = ext.extendedBy;
        extendedByName = ext.extendedByName;
        addedNodes = ext.addedNodes;
        addedEdges = ext.addedEdges;
        addedHierarchyEdges = ext.addedHierarchyEdges;
        addedAttributes = ext.addedAttributes;
        addedSources = ext.addedSources;
        comment = ext.comment;
        baseExtensionIndex = ext.baseExtensionIndex;
      }
    });
    migratedGraphs.add(pid, {
      id = meta.id;
      name = meta.name;
      creator = meta.creator;
      creatorName = meta.creatorName;
      publishedAt = meta.publishedAt;
      nodeCount = meta.nodeCount;
      edgeCount = meta.edgeCount;
      hierarchyEdgeCount = meta.hierarchyEdgeCount;
      attributeCount = meta.attributeCount;
      sourcesCount = meta.sourcesCount;
      extensionLog = newExtLog;
      artworkDataUrl = meta.artworkDataUrl;
      terrainParams = meta.terrainParams;
      authors = meta.authors;
      comment = meta.comment;
    });
  };

  { var publishedSourceGraphs = migratedGraphs };
};
