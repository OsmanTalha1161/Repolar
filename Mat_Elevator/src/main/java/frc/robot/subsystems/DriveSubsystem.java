package frc.robot.subsystems;

import com.revrobotics.PersistMode;
import com.revrobotics.RelativeEncoder;
import com.revrobotics.ResetMode;
import com.revrobotics.spark.SparkLowLevel.MotorType;
import com.revrobotics.spark.SparkMax;
import com.revrobotics.spark.config.SparkBaseConfig.IdleMode;
import com.revrobotics.spark.config.SparkMaxConfig;
import com.studica.frc.AHRS;
import com.studica.frc.AHRS.NavXComType;

import edu.wpi.first.math.geometry.Pose2d;
import edu.wpi.first.math.geometry.Rotation2d;
import edu.wpi.first.math.kinematics.DifferentialDriveOdometry;
import edu.wpi.first.math.util.Units;
import edu.wpi.first.wpilibj.RobotBase;
import edu.wpi.first.wpilibj.drive.DifferentialDrive;
import edu.wpi.first.wpilibj.smartdashboard.Field2d;
import edu.wpi.first.wpilibj.smartdashboard.SmartDashboard;
import edu.wpi.first.wpilibj2.command.SubsystemBase;
import frc.robot.Constants.DriveConstants;

public class DriveSubsystem extends SubsystemBase {
  private final SparkMax m_leftLeader = new SparkMax(DriveConstants.kLeftLeaderCanId, MotorType.kBrushless);
  private final SparkMax m_leftFollower = new SparkMax(DriveConstants.kLeftFollowerCanId, MotorType.kBrushless);
  private final SparkMax m_rightLeader = new SparkMax(DriveConstants.kRightLeaderCanId, MotorType.kBrushless);
  private final SparkMax m_rightFollower = new SparkMax(DriveConstants.kRightFollowerCanId, MotorType.kBrushless);

  private final RelativeEncoder m_leftEncoder = m_leftLeader.getEncoder();
  private final RelativeEncoder m_rightEncoder = m_rightLeader.getEncoder();

  private final DifferentialDrive m_drive = new DifferentialDrive(m_leftLeader, m_rightLeader);
  private final AHRS m_navx = new AHRS(NavXComType.kMXP_SPI);

  private final DifferentialDriveOdometry m_odometry;
  private final Field2d m_field = new Field2d();

  private double m_simLeftDistance = 0.0;
  private double m_simRightDistance = 0.0;
  private double m_simYaw = 0.0;
  private double m_lastForward = 0.0;
  private double m_lastRotation = 0.0;

  private static final double kWheelDiameterMeters = Units.inchesToMeters(6.0);
  private static final double kGearRatio = 8.46;
  private static final double kPositionConversionFactor = (Math.PI * kWheelDiameterMeters) / kGearRatio;

  public DriveSubsystem() {
    SparkMaxConfig globalConfig = new SparkMaxConfig();
    globalConfig
        .smartCurrentLimit(DriveConstants.kCurrentLimitAmps)
        .idleMode(IdleMode.kBrake);

    globalConfig.encoder
        .positionConversionFactor(kPositionConversionFactor)
        .velocityConversionFactor(kPositionConversionFactor / 60.0);

    SparkMaxConfig rightLeaderConfig = new SparkMaxConfig();
    rightLeaderConfig
        .apply(globalConfig)
        .inverted(true);

    SparkMaxConfig leftFollowerConfig = new SparkMaxConfig();
    leftFollowerConfig
        .apply(globalConfig)
        .follow(m_leftLeader);

    SparkMaxConfig rightFollowerConfig = new SparkMaxConfig();
    rightFollowerConfig
        .apply(globalConfig)
        .follow(m_rightLeader);

    m_leftLeader.configure(globalConfig, ResetMode.kResetSafeParameters, PersistMode.kPersistParameters);
    m_leftFollower.configure(leftFollowerConfig, ResetMode.kResetSafeParameters, PersistMode.kPersistParameters);
    m_rightLeader.configure(rightLeaderConfig, ResetMode.kResetSafeParameters, PersistMode.kPersistParameters);
    m_rightFollower.configure(rightFollowerConfig, ResetMode.kResetSafeParameters, PersistMode.kPersistParameters);

    m_leftEncoder.setPosition(0.0);
    m_rightEncoder.setPosition(0.0);
    m_navx.reset();

    m_odometry = new DifferentialDriveOdometry(
        getRotation2d(),
        m_leftEncoder.getPosition(),
        m_rightEncoder.getPosition());

    SmartDashboard.putData("Field", m_field);
  }

  public void arcadeDrive(double forward, double rotation) {
    m_lastForward = forward;
    m_lastRotation = rotation;
    m_drive.arcadeDrive(forward, rotation);
  }

  public Rotation2d getRotation2d() {
    if (RobotBase.isSimulation()) {
      return Rotation2d.fromDegrees(m_simYaw);
    }
    return m_navx.getRotation2d();
  }

  public Pose2d getPose() {
    return m_odometry.getPoseMeters();
  }

  public void resetGyro() {
    m_navx.reset();
    m_simYaw = 0.0;
  }

  public double getTiltDegrees() {
    if (RobotBase.isSimulation()) {
      return 0.0;
    }
    return Math.max(Math.abs(m_navx.getPitch()), Math.abs(m_navx.getRoll()));
  }

  @Override
  public void periodic() {
    double leftDist = RobotBase.isSimulation() ? m_simLeftDistance : m_leftEncoder.getPosition();
    double rightDist = RobotBase.isSimulation() ? m_simRightDistance : m_rightEncoder.getPosition();
    m_odometry.update(getRotation2d(), leftDist, rightDist);
    m_field.setRobotPose(getPose());

    SmartDashboard.putNumber("Drive/NavX_Aci_Derece", getRotation2d().getDegrees());
    SmartDashboard.putNumber("Drive/Egim_Derece", getTiltDegrees());
    SmartDashboard.putNumber("Drive/Sol_Mesafe_m", leftDist);
    SmartDashboard.putNumber("Drive/Sag_Mesafe_m", rightDist);
    SmartDashboard.putNumber("Drive/Ileri_Giris", m_lastForward);
    SmartDashboard.putNumber("Drive/Donus_Giris", m_lastRotation);
  }

  @Override
  public void simulationPeriodic() {
    double dt = 0.02;
    double maxSpeedMetersPerSec = 3.5;
    double maxTurnDegPerSec = 180.0;

    double linearVel = m_lastForward * maxSpeedMetersPerSec;
    double angularVel = m_lastRotation * maxTurnDegPerSec;

    m_simYaw += angularVel * dt;

    double leftVel = linearVel - Math.toRadians(angularVel) * 0.3;
    double rightVel = linearVel + Math.toRadians(angularVel) * 0.3;

    m_simLeftDistance += leftVel * dt;
    m_simRightDistance += rightVel * dt;
  }
}