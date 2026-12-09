// Companion stack for the OosMobileBackend HTTP API and PostgreSQL instance.
const ref = Ref => ({Ref});
const attr = (name,key) => ({'Fn::GetAtt':[name,key]});
const sub = value => ({'Fn::Sub':value});
const parameters=Object.fromEntries(['ApiId','ArtifactBucket','ArtifactKey','DbHost','AdminSecretArn','AdminUser','ApiRole','SchemaRole','SecurityGroups','PrivateSubnets','FirebaseProject','NativeAppIds'].map(n=>[n,{Type:['SecurityGroups','PrivateSubnets'].includes(n)?'CommaDelimitedList':'String'}]));
parameters.AppleIapSecretArn={Type:'String',Default:''};
parameters.EliteTestingInvitationHash={Type:'String',Default:''};
parameters.EliteTestingExpires={Type:'String',Default:''};
function fn(handler,admin=false) {
  const variables={DB_HOST:ref('DbHost'),DB_USER:admin?ref('AdminUser'):'oos_api'};
  if(admin) variables.ADMIN_SECRET=ref('AdminSecretArn');
  else Object.assign(variables,{FIREBASE_PROJECT_NUMBER:ref('FirebaseProject'),NATIVE_APP_IDS:ref('NativeAppIds')});
  return {Type:'AWS::Lambda::Function',Properties:{Handler:handler,Runtime:'nodejs22.x',Timeout:admin?90:25,MemorySize:512,Role:ref(admin?'SchemaRole':'ApiRole'),
    VpcConfig:{SubnetIds:ref('PrivateSubnets'),SecurityGroupIds:ref('SecurityGroups')},Environment:{Variables:variables},Code:{S3Bucket:ref('ArtifactBucket'),S3Key:ref('ArtifactKey')}}};
}
const resources={Features:fn('features.http'),Schema:fn('schema.migrate',true),Clean:fn('features.cleanup')};
resources.Features.Properties.Environment.Variables.APPLE_IAP_SECRET=ref('AppleIapSecretArn');
resources.Features.Properties.Environment.Variables.ELITE_TESTING_INVITATION_SHA256=ref('EliteTestingInvitationHash');
resources.Features.Properties.Environment.Variables.ELITE_TESTING_EXPIRES=ref('EliteTestingExpires');
resources.Integration={Type:'AWS::ApiGatewayV2::Integration',Properties:{ApiId:ref('ApiId'),IntegrationType:'AWS_PROXY',IntegrationUri:attr('Features','Arn'),PayloadFormatVersion:'2.0'}};
for(const [key,path] of Object.entries({Nationwide:'GET /api/map-aircraft',Police:'ANY /api/police',Riders:'ANY /api/rider-service/{proxy+}'})) resources[key]={
  Type:'AWS::ApiGatewayV2::Route',Properties:{ApiId:ref('ApiId'),RouteKey:path,Target:sub('integrations/${Integration}')}};
resources.Invoke={Type:'AWS::Lambda::Permission',Properties:{FunctionName:ref('Features'),Action:'lambda:InvokeFunction',Principal:'apigateway.amazonaws.com',SourceArn:sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${ApiId}/*/*/api/*')}};
resources.Expiry={Type:'AWS::Events::Rule',Properties:{ScheduleExpression:'rate(1 minute)',Targets:[{Id:'RemoveExpired',Arn:attr('Clean','Arn')}]}};
resources.ExpiryPermission={Type:'AWS::Lambda::Permission',Properties:{FunctionName:ref('Clean'),Action:'lambda:InvokeFunction',Principal:'events.amazonaws.com',SourceArn:attr('Expiry','Arn')}};
for(const name of ['Features','Schema','Clean']) resources[name+'Logs']={Type:'AWS::Logs::LogGroup',Properties:{LogGroupName:{'Fn::Join':['',['/aws/lambda/',ref(name)]]},RetentionInDays:7}};
console.log(JSON.stringify({AWSTemplateFormatVersion:'2010-09-09',Parameters:parameters,Resources:resources,Outputs:{SchemaFunction:{Value:ref('Schema')},FeatureFunction:{Value:ref('Features')}}}));
